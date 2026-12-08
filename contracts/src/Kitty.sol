// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/**
 * @title Kitty
 * @notice Shared emergency funds for groups of people who know each other. A kitty has an admin, who invites members,
 *         and a fixed amount each member pays in every period (a week, a month…), in HYPE or a token. What's paid in
 *         is held here as the kitty's pot.
 *
 *         A member who is paid up can file a claim for part of the pot (at most the kitty's cap, a share of the pot)
 *         with a reason. The members who were in the kitty when it was filed vote. When the vote ends, the claim is
 *         paid if more than half of those who could vote said yes; if every one of them says yes it's paid at once.
 *         Members who are behind can't claim or vote until they pay what they missed.
 *
 *         Each member owns a share of the pot in proportion to what they paid in, adjusted so that someone joining
 *         later owns exactly what they paid. Claims paid out come out of everyone's share. A member can leave at any
 *         time, and takes their share of what's in the pot with them; because claims are only paid after the vote
 *         ends, a member who disagrees with a claim can leave first with their full share. The admin can remove a
 *         member, who is then paid their share in the same way. Members can vote to close a kitty, or the admin can;
 *         after that, each member takes their share back.
 *
 *         The fee (`feeBps` when the kitty was made, 0.5% at launch, at most 2%) is taken only from HYPE paid out on
 *         claims, and goes to the fee vault. Payments, leaving and closing carry no fee. Payments a wallet won't
 *         accept wait in the contract for that wallet. The owner can change only the fee for kitties made afterwards.
 */
contract Kitty is Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum ClaimState {
        Open, // being voted on; see `endsAt`
        Paid,
        Rejected, // not enough yes votes, or the kitty closed or the claimant left before it could be paid
        Withdrawn // by the claimant

    }

    struct Fund {
        address admin;
        address token;
        uint128 dues; // per member per period
        uint128 pot; // held for this kitty
        uint256 units; // the members' shares of the pot, in total
        uint128 paidIn; // all payments, ever
        uint128 paidOut; // all claims paid, ever (before the fee)
        uint40 startedAt;
        uint32 period; // seconds
        uint32 votePeriod; // seconds
        uint16 capBps; // largest claim, as a share of the pot
        uint16 feeBps;
        uint16 members;
        uint16 closeVotes;
        uint8 waitPeriods; // periods a member must have been in before they can claim
        bool closed;
        uint32 claims;
        string name;
        string about;
    }

    struct Member {
        bool invited;
        bool active;
        bool votedClose;
        bool listed; // already in `_fundsOf`
        uint32 joinedPeriod;
        uint32 paidThrough; // periods paid for, counted from the kitty's start: paid up while above the current one
        uint40 joinedAt;
        uint128 paidIn;
        uint128 received; // claims paid to them (before the fee)
        uint64 lastClaim; // their latest claim's id + 1
        uint256 units;
    }

    struct Claim {
        uint64 fund;
        address claimant;
        uint128 amount;
        uint128 paid;
        uint40 openedAt;
        uint40 endsAt;
        uint16 voters; // members who could vote when it was filed
        uint16 yes;
        uint16 no;
        ClaimState state;
        string reason;
    }

    struct FundInput {
        address token;
        uint128 dues;
        uint32 period;
        uint32 votePeriod;
        uint16 capBps;
        uint8 waitPeriods;
        string name;
        string about;
    }

    uint16 public constant BPS = 10_000;
    uint16 public constant MAX_FEE_BPS = 200;
    uint16 public constant MIN_CAP_BPS = 500;
    uint16 public constant MAX_CAP_BPS = 5_000;
    uint32 public constant MIN_PERIOD = 1 days;
    uint32 public constant MAX_PERIOD = 90 days;
    uint32 public constant MIN_VOTE = 1 days;
    uint32 public constant MAX_VOTE = 14 days;
    uint8 public constant MAX_WAIT = 12;
    uint256 public constant MAX_AHEAD = 12; // periods a member can pay ahead
    uint256 public constant MAX_MEMBERS = 100;
    uint256 public constant MAX_INVITES = 50; // per call
    uint256 public constant MAX_NAME = 60;
    uint256 public constant MAX_ABOUT = 600;
    uint256 public constant MAX_REASON = 280;
    address public constant HYPE = address(0);
    uint256 public constant PUSH_GAS = 50_000;

    address payable public immutable feeVault;
    uint16 public feeBps;

    Fund[] private _funds;
    Claim[] private _claims;
    mapping(uint256 id => mapping(address wallet => Member)) private _member;
    mapping(uint256 id => address[]) private _list; // current members
    mapping(uint256 id => mapping(address wallet => uint256)) private _pos; // index in `_list` + 1
    mapping(uint256 id => uint256[]) private _fundClaims;
    /// Kitties a wallet was invited to or runs (it may since have left; check `getMember`).
    mapping(address wallet => uint256[]) private _fundsOf;
    /// 0 = hasn't voted, 1 = yes, 2 = no.
    mapping(uint256 claim => mapping(address wallet => uint8)) public voteOf;
    /// Payments a wallet didn't accept, waiting to be withdrawn: wallet => token => amount.
    mapping(address wallet => mapping(address token => uint256)) public owed;

    event Created(uint256 indexed id, address indexed admin, address token, uint256 dues, uint32 period);
    event Invited(uint256 indexed id, address indexed wallet, bool invited);
    event Joined(uint256 indexed id, address indexed wallet);
    event Contributed(uint256 indexed id, address indexed wallet, uint256 amount, uint32 paidThrough);
    event Left(uint256 indexed id, address indexed wallet, uint256 share, bool removed);
    event ClaimOpened(
        uint256 indexed claim, uint256 indexed id, address indexed claimant, uint256 amount, uint40 endsAt
    );
    event Voted(uint256 indexed claim, address indexed wallet, bool yes);
    event ClaimSettled(uint256 indexed claim, bool paid, uint256 amount, uint256 fee);
    event ClaimWithdrawn(uint256 indexed claim);
    event CloseVoted(uint256 indexed id, address indexed wallet, uint16 votes);
    event Closed(uint256 indexed id);
    event AdminSet(uint256 indexed id, address indexed admin);
    event Paid(address indexed wallet, address indexed token, uint256 amount, bool delivered);
    event Withdrawn(address indexed wallet, address indexed token, uint256 amount);
    event FeeSet(uint16 feeBps);

    error InvalidConfig();
    error BadFund();
    error BadClaim();
    error BadTerms();
    error BadText();
    error BadAmount();
    error NotAllowed();
    error NotNow();
    error Full();
    error NothingOwed();
    error TransferFailed();

    constructor(address owner_, address payable feeVault_, uint16 feeBps_) Ownable(owner_) {
        if (feeVault_ == address(0)) revert InvalidConfig();
        feeVault = feeVault_;
        _setFee(feeBps_);
    }

    // ------------------------------------------------------------------- admin

    /// @notice Starts a kitty. The caller is its admin and is invited; they join like everyone else.
    function create(FundInput calldata i) external returns (uint256 id) {
        if (i.token != HYPE && i.token.code.length == 0) revert BadTerms();
        if (i.dues == 0) revert BadTerms();
        if (i.period < MIN_PERIOD || i.period > MAX_PERIOD) revert BadTerms();
        if (i.votePeriod < MIN_VOTE || i.votePeriod > MAX_VOTE) revert BadTerms();
        if (i.capBps < MIN_CAP_BPS || i.capBps > MAX_CAP_BPS || i.waitPeriods > MAX_WAIT) revert BadTerms();
        uint256 n = bytes(i.name).length;
        if (n == 0 || n > MAX_NAME || bytes(i.about).length > MAX_ABOUT) revert BadText();

        id = _funds.length;
        Fund storage f = _funds.push();
        f.admin = msg.sender;
        f.token = i.token;
        f.dues = i.dues;
        f.period = i.period;
        f.votePeriod = i.votePeriod;
        f.capBps = i.capBps;
        f.waitPeriods = i.waitPeriods;
        f.feeBps = feeBps;
        f.startedAt = uint40(block.timestamp);
        f.name = i.name;
        f.about = i.about;
        emit Created(id, msg.sender, i.token, i.dues, i.period);
        _invite(id, msg.sender);
    }

    /// @notice Invites wallets to join. An invite stays open until it's used or taken back.
    function invite(uint256 id, address[] calldata wallets) external {
        Fund storage f = _admin(id);
        if (f.closed) revert NotNow();
        if (wallets.length == 0 || wallets.length > MAX_INVITES) revert BadAmount();
        for (uint256 i; i < wallets.length; ++i) {
            if (wallets[i] == address(0)) revert NotAllowed();
            if (!_member[id][wallets[i]].active) _invite(id, wallets[i]);
        }
    }

    function uninvite(uint256 id, address wallet) external {
        _admin(id);
        Member storage m = _member[id][wallet];
        if (!m.invited) revert NotAllowed();
        m.invited = false;
        emit Invited(id, wallet, false);
    }

    /// @notice Removes a member. They're paid their share of the pot, as if they had left.
    function remove(uint256 id, address wallet) external nonReentrant {
        Fund storage f = _admin(id);
        _exit(id, f, wallet, true);
    }

    function setAdmin(uint256 id, address admin) external {
        _admin(id);
        if (admin == address(0)) revert NotAllowed();
        _funds[id].admin = admin;
        _listFor(id, admin);
        emit AdminSet(id, admin);
    }

    /// @notice Closes the kitty: no more payments or claims. Members then leave with their share.
    function close(uint256 id) external {
        Fund storage f = _admin(id);
        if (f.closed) revert NotNow();
        _close(id, f);
    }

    // ----------------------------------------------------------------- members

    /// @notice Joins a kitty you're invited to, paying for the current period.
    function join(uint256 id) external payable nonReentrant {
        Fund storage f = _get(id);
        Member storage m = _member[id][msg.sender];
        if (f.closed) revert NotNow();
        if (!m.invited || m.active) revert NotAllowed();
        if (f.members >= MAX_MEMBERS) revert Full();
        uint32 cur = _current(f);
        m.invited = false;
        m.active = true;
        m.joinedPeriod = cur;
        m.joinedAt = uint40(block.timestamp);
        m.paidThrough = cur;
        f.members += 1;
        _list[id].push(msg.sender);
        _pos[id][msg.sender] = _list[id].length;
        emit Joined(id, msg.sender);
        _contribute(id, f, m, 1);
    }

    /// @notice Pays for the next `periods` periods, starting with the first one you haven't paid for (so anything
    ///         missed comes first). Up to 12 periods ahead.
    function pay(uint256 id, uint256 periods) external payable nonReentrant {
        Fund storage f = _get(id);
        Member storage m = _member[id][msg.sender];
        if (f.closed) revert NotNow();
        if (!m.active) revert NotAllowed();
        if (periods == 0 || uint256(m.paidThrough) + periods > uint256(_current(f)) + 1 + MAX_AHEAD) {
            revert BadAmount();
        }
        _contribute(id, f, m, periods);
    }

    /// @notice Leaves the kitty with your share of the pot.
    function leave(uint256 id) external nonReentrant {
        Fund storage f = _get(id);
        _exit(id, f, msg.sender, false);
    }

    /// @notice Votes to close the kitty. It closes once more than half of its members have.
    function voteClose(uint256 id) external {
        Fund storage f = _get(id);
        Member storage m = _member[id][msg.sender];
        if (f.closed) revert NotNow();
        if (!m.active || m.votedClose) revert NotAllowed();
        m.votedClose = true;
        f.closeVotes += 1;
        emit CloseVoted(id, msg.sender, f.closeVotes);
        if (uint256(f.closeVotes) * 2 > f.members) _close(id, f);
    }

    // ------------------------------------------------------------------ claims

    /// @notice Asks for `amount` from the pot, at most the kitty's cap. You must be paid up and have been in for the
    ///         kitty's waiting time, and your last claim must be finished.
    function claim(uint256 id, uint128 amount, string calldata reason) external returns (uint256 c) {
        Fund storage f = _get(id);
        Member storage m = _member[id][msg.sender];
        if (f.closed) revert NotNow();
        uint32 cur = _current(f);
        if (!m.active || m.paidThrough <= cur) revert NotAllowed();
        if (cur < uint256(m.joinedPeriod) + f.waitPeriods) revert NotNow();
        // The last one must be finished first (anyone can settle it once its vote has ended).
        if (m.lastClaim != 0 && _claims[m.lastClaim - 1].state == ClaimState.Open) revert NotNow();
        if (amount == 0 || amount > _cap(f)) revert BadAmount();
        uint256 n = bytes(reason).length;
        if (n == 0 || n > MAX_REASON) revert BadText();
        uint256 voters = _voters(id, msg.sender, cur);
        if (voters == 0) revert NotAllowed();

        c = _claims.length;
        Claim storage k = _claims.push();
        k.fund = uint64(id);
        k.claimant = msg.sender;
        k.amount = amount;
        k.openedAt = uint40(block.timestamp);
        k.endsAt = uint40(block.timestamp + f.votePeriod);
        k.voters = uint16(voters);
        k.reason = reason;
        m.lastClaim = uint64(c + 1);
        f.claims += 1;
        _fundClaims[id].push(c);
        emit ClaimOpened(c, id, msg.sender, amount, k.endsAt);
    }

    /// @notice Votes on a claim. Members who joined before it was filed and are paid up can vote, once.
    ///         If every one of them votes yes, it's paid at once.
    function vote(uint256 c, bool yes) external nonReentrant {
        Claim storage k = _claim(c);
        Fund storage f = _funds[k.fund];
        Member storage m = _member[k.fund][msg.sender];
        if (!_live(k) || f.closed) revert NotNow();
        if (msg.sender == k.claimant || !m.active || m.joinedAt >= k.openedAt || m.paidThrough <= _current(f)) {
            revert NotAllowed();
        }
        if (voteOf[c][msg.sender] != 0) revert NotAllowed();
        voteOf[c][msg.sender] = yes ? 1 : 2;
        if (yes) k.yes += 1;
        else k.no += 1;
        emit Voted(c, msg.sender, yes);
        if (k.no == 0 && k.yes >= k.voters) _settle(c, k, f);
    }

    /// @notice Finishes a claim once its vote has ended: pays it if more than half of those who could vote said yes.
    function settle(uint256 c) external nonReentrant {
        Claim storage k = _claim(c);
        if (k.state != ClaimState.Open || block.timestamp < k.endsAt) revert NotNow();
        _settle(c, k, _funds[k.fund]);
    }

    function withdrawClaim(uint256 c) external {
        Claim storage k = _claim(c);
        if (msg.sender != k.claimant) revert NotAllowed();
        if (k.state != ClaimState.Open) revert NotNow();
        k.state = ClaimState.Withdrawn;
        emit ClaimWithdrawn(c);
    }

    /// @notice Withdraws what's waiting for `wallet` (payments its wallet didn't accept), to that wallet.
    function withdraw(address wallet, address[] calldata tokens) external nonReentrant {
        bool any;
        for (uint256 i; i < tokens.length; ++i) {
            uint256 amount = owed[wallet][tokens[i]];
            if (amount == 0) continue;
            owed[wallet][tokens[i]] = 0;
            if (!_tryTransfer(tokens[i], wallet, amount)) revert TransferFailed();
            emit Withdrawn(wallet, tokens[i], amount);
            any = true;
        }
        if (!any) revert NothingOwed();
    }

    // ------------------------------------------------------------------- reads

    function fundCount() external view returns (uint256) {
        return _funds.length;
    }

    function claimCount() external view returns (uint256) {
        return _claims.length;
    }

    function getFund(uint256 id) public view returns (Fund memory) {
        return _get(id);
    }

    function getFunds(uint256[] calldata ids) external view returns (Fund[] memory out) {
        out = new Fund[](ids.length);
        for (uint256 i; i < ids.length; ++i) {
            out[i] = getFund(ids[i]);
        }
    }

    /// @notice The period the kitty is in now, counted from 0 at its start.
    function currentPeriod(uint256 id) external view returns (uint32) {
        return _current(_get(id));
    }

    /// @notice The largest claim the pot allows right now.
    function maxClaim(uint256 id) external view returns (uint256) {
        return _cap(_get(id));
    }

    function getMember(uint256 id, address wallet) external view returns (Member memory) {
        return _member[id][wallet];
    }

    /// @notice The current members, with their details and their share of the pot.
    function getMembers(uint256 id)
        external
        view
        returns (address[] memory wallets, Member[] memory info, uint256[] memory shares)
    {
        Fund storage f = _get(id);
        wallets = _list[id];
        info = new Member[](wallets.length);
        shares = new uint256[](wallets.length);
        for (uint256 i; i < wallets.length; ++i) {
            info[i] = _member[id][wallets[i]];
            shares[i] = _share(f, info[i].units);
        }
    }

    /// @notice What `wallet` would take with them if it left now.
    function shareOf(uint256 id, address wallet) external view returns (uint256) {
        return _share(_get(id), _member[id][wallet].units);
    }

    function getClaim(uint256 c) public view returns (Claim memory) {
        return _claim(c);
    }

    function getClaims(uint256[] calldata cs) external view returns (Claim[] memory out) {
        out = new Claim[](cs.length);
        for (uint256 i; i < cs.length; ++i) {
            out[i] = getClaim(cs[i]);
        }
    }

    /// @notice Claim ids filed in a kitty, oldest first, from `start`.
    function fundClaims(uint256 id, uint256 start, uint256 count) external view returns (uint256[] memory out) {
        uint256[] storage all = _fundClaims[id];
        if (start >= all.length) return out;
        uint256 end = start + count > all.length ? all.length : start + count;
        out = new uint256[](end - start);
        for (uint256 i = start; i < end; ++i) {
            out[i - start] = all[i];
        }
    }

    function fundsOf(address wallet) external view returns (uint256[] memory) {
        return _fundsOf[wallet];
    }

    function owedMany(address wallet, address[] calldata tokens) external view returns (uint256[] memory out) {
        out = new uint256[](tokens.length);
        for (uint256 i; i < tokens.length; ++i) {
            out[i] = owed[wallet][tokens[i]];
        }
    }

    // ------------------------------------------------------------------- owner

    /// @notice Changes the fee for kitties made from now on. Existing ones keep theirs.
    function setFee(uint16 feeBps_) external onlyOwner {
        _setFee(feeBps_);
    }

    // ---------------------------------------------------------------- internal

    function _get(uint256 id) private view returns (Fund storage) {
        if (id >= _funds.length) revert BadFund();
        return _funds[id];
    }

    function _admin(uint256 id) private view returns (Fund storage f) {
        f = _get(id);
        if (msg.sender != f.admin) revert NotAllowed();
    }

    function _claim(uint256 c) private view returns (Claim storage) {
        if (c >= _claims.length) revert BadClaim();
        return _claims[c];
    }

    function _current(Fund storage f) private view returns (uint32) {
        return uint32((block.timestamp - f.startedAt) / f.period);
    }

    function _cap(Fund storage f) private view returns (uint256) {
        return uint256(f.pot) * f.capBps / BPS;
    }

    function _share(Fund storage f, uint256 units) private view returns (uint256) {
        return f.units == 0 ? 0 : uint256(f.pot) * units / f.units;
    }

    function _live(Claim storage k) private view returns (bool) {
        return k.state == ClaimState.Open && block.timestamp < k.endsAt;
    }

    /// Members other than `skip` who are paid up for period `cur` and joined before now (so they can vote on a claim
    /// filed now).
    function _voters(uint256 id, address skip, uint32 cur) private view returns (uint256 n) {
        address[] storage list = _list[id];
        for (uint256 i; i < list.length; ++i) {
            Member storage m = _member[id][list[i]];
            if (list[i] != skip && m.paidThrough > cur && m.joinedAt < block.timestamp) ++n;
        }
    }

    function _invite(uint256 id, address wallet) private {
        _member[id][wallet].invited = true;
        _listFor(id, wallet);
        emit Invited(id, wallet, true);
    }

    function _listFor(uint256 id, address wallet) private {
        Member storage m = _member[id][wallet];
        if (m.listed) return;
        m.listed = true;
        _fundsOf[wallet].push(id);
    }

    function _contribute(uint256 id, Fund storage f, Member storage m, uint256 periods) private {
        uint256 amount = uint256(f.dues) * periods;
        if (amount > type(uint128).max - f.paidIn) revert BadAmount();
        _take(f.token, amount);
        // Shares are priced at what the pot holds now, so a later payment owns exactly what it added.
        uint256 units = f.units == 0 || f.pot == 0 ? amount : amount * f.units / f.pot;
        m.units += units;
        f.units += units;
        f.pot += uint128(amount);
        f.paidIn += uint128(amount);
        m.paidIn += uint128(amount);
        m.paidThrough += uint32(periods);
        emit Contributed(id, msg.sender, amount, m.paidThrough);
    }

    function _exit(uint256 id, Fund storage f, address wallet, bool removed) private {
        Member storage m = _member[id][wallet];
        if (!m.active) revert NotAllowed();
        uint256 share = _share(f, m.units);
        f.pot -= uint128(share);
        f.units -= m.units;
        m.units = 0;
        m.active = false;
        if (m.votedClose) {
            m.votedClose = false;
            f.closeVotes -= 1;
        }
        if (m.lastClaim != 0) {
            Claim storage k = _claims[m.lastClaim - 1];
            if (k.state == ClaimState.Open) {
                k.state = ClaimState.Withdrawn;
                emit ClaimWithdrawn(m.lastClaim - 1);
            }
        }
        // Swap the last member into this one's place.
        address[] storage list = _list[id];
        uint256 p = _pos[id][wallet];
        address last = list[list.length - 1];
        list[p - 1] = last;
        _pos[id][last] = p;
        list.pop();
        delete _pos[id][wallet];
        f.members -= 1;
        emit Left(id, wallet, share, removed);
        if (!f.closed && f.members > 0 && uint256(f.closeVotes) * 2 > f.members) _close(id, f);
        _pay(wallet, f.token, share);
    }

    function _close(uint256 id, Fund storage f) private {
        f.closed = true;
        emit Closed(id);
    }

    function _settle(uint256 c, Claim storage k, Fund storage f) private {
        uint256 amount = k.amount;
        uint256 cap = _cap(f);
        if (amount > cap) amount = cap;
        bool pass = !f.closed && _member[k.fund][k.claimant].active && amount > 0 && uint256(k.yes) * 2 > k.voters;
        if (!pass) {
            k.state = ClaimState.Rejected;
            emit ClaimSettled(c, false, 0, 0);
            return;
        }
        k.state = ClaimState.Paid;
        k.paid = uint128(amount);
        f.pot -= uint128(amount);
        f.paidOut += uint128(amount);
        _member[k.fund][k.claimant].received += uint128(amount);
        uint256 fee = f.token == HYPE ? amount * f.feeBps / BPS : 0;
        if (fee > 0) {
            (bool ok,) = feeVault.call{value: fee}("");
            if (!ok) revert TransferFailed();
        }
        emit ClaimSettled(c, true, amount, fee);
        _pay(k.claimant, f.token, amount - fee);
    }

    function _take(address token, uint256 amount) private {
        if (token == HYPE) {
            if (msg.value != amount) revert BadAmount();
        } else {
            if (msg.value != 0) revert BadAmount();
            uint256 before = IERC20(token).balanceOf(address(this));
            IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
            // A token that takes a cut in transit would leave the pot short of what members paid.
            if (IERC20(token).balanceOf(address(this)) - before != amount) revert BadAmount();
        }
    }

    /// Tries to deliver; if the wallet won't take it, it waits in `owed` for them. HYPE is sent with limited gas and
    /// without copying what the wallet returns, so no wallet can block a payout or someone leaving.
    function _pay(address to, address token, uint256 amount) private {
        if (amount == 0) return;
        bool ok;
        if (token == HYPE) {
            assembly ("memory-safe") {
                ok := call(PUSH_GAS, to, amount, 0, 0, 0, 0)
            }
        } else {
            ok = _tryTransfer(token, to, amount);
        }
        if (!ok) owed[to][token] += amount;
        emit Paid(to, token, amount, ok);
    }

    function _tryTransfer(address token, address to, uint256 amount) private returns (bool ok) {
        if (token == HYPE) {
            (ok,) = to.call{value: amount}("");
            return ok;
        }
        bytes memory ret;
        (ok, ret) = token.call(abi.encodeCall(IERC20.transfer, (to, amount)));
        return ok && (ret.length == 0 ? token.code.length != 0 : abi.decode(ret, (bool)));
    }

    function _setFee(uint16 feeBps_) private {
        if (feeBps_ > MAX_FEE_BPS) revert InvalidConfig();
        feeBps = feeBps_;
        emit FeeSet(feeBps_);
    }
}
