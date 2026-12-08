// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {KittyFeeVault} from "../src/KittyFeeVault.sol";
import {Kitty} from "../src/Kitty.sol";

contract Coin is ERC20 {
    constructor() ERC20("Coin", "COIN") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

/// Keeps 1% of every transfer.
contract TaxCoin is ERC20 {
    constructor() ERC20("Tax", "TAX") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function _update(address from, address to, uint256 value) internal override {
        if (from != address(0) && to != address(0)) {
            uint256 tax = value / 100;
            super._update(from, address(0xdead), tax);
            value -= tax;
        }
        super._update(from, to, value);
    }
}

/// A wallet that is a contract: it can refuse HYPE, or burn all the gas it's given.
contract Wallet {
    uint256 public mode; // 0 accept, 1 refuse, 2 burn gas

    function setMode(uint256 m) external {
        mode = m;
    }

    function exec(address to, uint256 value, bytes calldata data) external payable returns (bytes memory) {
        (bool ok, bytes memory ret) = to.call{value: value}(data);
        require(ok, "call failed");
        return ret;
    }

    receive() external payable {
        if (mode == 1) revert("no");
        if (mode == 2) {
            while (true) {}
        }
    }
}

contract KittyTest is Test {
    KittyFeeVault vault;
    Kitty k;
    address owner = address(0x0A);
    address ana = address(0xA1);
    address ben = address(0xB1);
    address cai = address(0xC1);
    address dee = address(0xD1);
    address eve = address(0xE1);
    uint32 constant MONTH = 30 days;

    function setUp() public {
        vm.warp(1_800_000_000);
        vault = new KittyFeeVault(owner, owner);
        k = new Kitty(owner, payable(address(vault)), 50);
        for (uint160 i = 1; i < 0x100; ++i) {
            vm.deal(address(i), 1000 ether);
        }
    }

    function _in(address token, uint128 dues) internal pure returns (Kitty.FundInput memory i) {
        i.token = token;
        i.dues = dues;
        i.period = MONTH;
        i.votePeriod = 3 days;
        i.capBps = 2_500;
        i.name = "Flat 4 fund";
        i.about = "For emergencies.";
    }

    /// ana starts a 1 HYPE a month kitty and everyone in `others` joins it.
    function _kitty(address[] memory others) internal returns (uint256 id) {
        vm.prank(ana);
        id = k.create(_in(address(0), 1 ether));
        if (others.length > 0) {
            vm.prank(ana);
            k.invite(id, others);
        }
        _join(id, ana);
        for (uint256 i; i < others.length; ++i) {
            _join(id, others[i]);
        }
    }

    function _join(uint256 id, address who) internal {
        uint256 dues = k.getFund(id).dues;
        vm.prank(who);
        k.join{value: dues}(id);
        vm.warp(block.timestamp + 1); // a claim filed in the same second couldn't take their vote
    }

    function _four() internal returns (uint256) {
        address[] memory o = new address[](3);
        (o[0], o[1], o[2]) = (ben, cai, dee);
        return _kitty(o);
    }

    function _claim(uint256 id, address who, uint128 amount) internal returns (uint256 c) {
        vm.prank(who);
        c = k.claim(id, amount, "Boiler broke");
    }

    function _vote(uint256 c, address who, bool yes) internal {
        vm.prank(who);
        k.vote(c, yes);
    }

    function test_joinClaimVoteAndPay() public {
        uint256 id = _four();
        Kitty.Fund memory f = k.getFund(id);
        assertEq(f.pot, 4 ether);
        assertEq(f.members, 4);
        assertEq(address(k).balance, 4 ether);

        uint256 c = _claim(id, ben, 1 ether);
        Kitty.Claim memory cl = k.getClaim(c);
        assertEq(cl.voters, 3);
        _vote(c, cai, true);
        _vote(c, dee, true);
        _vote(c, ana, false);
        vm.expectRevert(Kitty.NotAllowed.selector);
        _vote(c, cai, true); // once
        vm.expectRevert(Kitty.NotAllowed.selector);
        _vote(c, ben, true); // not on your own claim
        vm.expectRevert(Kitty.NotNow.selector);
        k.settle(c); // not before the vote ends

        uint256 before = ben.balance;
        vm.warp(block.timestamp + 3 days);
        vm.expectRevert(Kitty.NotNow.selector);
        _vote(c, cai, true);
        vm.prank(eve);
        k.settle(c);
        cl = k.getClaim(c);
        assertEq(uint8(cl.state), uint8(Kitty.ClaimState.Paid));
        assertEq(cl.paid, 1 ether);
        assertEq(ben.balance - before, 0.995 ether);
        assertEq(address(vault).balance, 0.005 ether);
        assertEq(k.getFund(id).pot, 3 ether);
        assertEq(k.getMember(id, ben).received, 1 ether);

        // Everyone, ben included, now owns a quarter of 3.
        assertEq(k.shareOf(id, cai), 0.75 ether);
        before = ben.balance;
        vm.prank(ben);
        k.leave(id);
        assertEq(ben.balance - before, 0.75 ether);
        assertEq(k.getFund(id).members, 3);
        (address[] memory ws,,) = k.getMembers(id);
        assertEq(ws.length, 3);
        vm.expectRevert(Kitty.NotAllowed.selector);
        vm.prank(ben);
        k.leave(id);
    }

    function test_everyoneSayingYesPaysAtOnce() public {
        address[] memory o = new address[](2);
        (o[0], o[1]) = (ben, cai);
        uint256 id = _kitty(o);
        uint256 c = _claim(id, ben, 0.5 ether);
        _vote(c, ana, true);
        assertEq(uint8(k.getClaim(c).state), uint8(Kitty.ClaimState.Open));
        uint256 before = ben.balance;
        _vote(c, cai, true);
        assertEq(uint8(k.getClaim(c).state), uint8(Kitty.ClaimState.Paid));
        assertEq(ben.balance - before, 0.4975 ether);
    }

    function test_halfIsNotEnough() public {
        address[] memory o = new address[](4);
        (o[0], o[1], o[2], o[3]) = (ben, cai, dee, eve);
        uint256 id = _kitty(o);
        uint256 c = _claim(id, eve, 1 ether);
        assertEq(k.getClaim(c).voters, 4);
        _vote(c, ana, true);
        _vote(c, ben, true);
        _vote(c, cai, false);
        vm.warp(block.timestamp + 3 days);
        k.settle(c);
        assertEq(uint8(k.getClaim(c).state), uint8(Kitty.ClaimState.Rejected));
        assertEq(k.getFund(id).pot, 5 ether);
        vm.expectRevert(Kitty.NotNow.selector);
        k.settle(c);
        // With that one finished, eve can file another.
        _claim(id, eve, 1 ether);
    }

    function test_oneClaimAtATimeAndWithdraw() public {
        uint256 id = _four();
        uint256 c = _claim(id, ben, 1 ether);
        vm.expectRevert(Kitty.NotNow.selector);
        _claim(id, ben, 0.5 ether);
        vm.warp(block.timestamp + 3 days);
        vm.expectRevert(Kitty.NotNow.selector); // ended but not settled yet
        _claim(id, ben, 0.5 ether);
        vm.expectRevert(Kitty.NotAllowed.selector);
        vm.prank(cai);
        k.withdrawClaim(c);
        vm.prank(ben);
        k.withdrawClaim(c);
        assertEq(uint8(k.getClaim(c).state), uint8(Kitty.ClaimState.Withdrawn));
        _claim(id, ben, 0.5 ether);
    }

    function test_membersBehindCatchUpFirst() public {
        uint256 id = _four();
        assertEq(k.currentPeriod(id), 0);
        vm.warp(block.timestamp + MONTH);
        assertEq(k.currentPeriod(id), 1);
        // ben hasn't paid for this month: he can't claim or vote.
        vm.expectRevert(Kitty.NotAllowed.selector);
        _claim(id, ben, 0.5 ether);
        vm.prank(cai);
        k.pay{value: 1 ether}(id, 1);
        vm.prank(dee);
        k.pay{value: 1 ether}(id, 1);
        uint256 c = _claim(id, cai, 0.5 ether);
        assertEq(k.getClaim(c).voters, 1); // only dee is paid up
        vm.expectRevert(Kitty.NotAllowed.selector);
        _vote(c, ben, true);

        // Three months on, ben owes for months 1, 2 and 3: paying one isn't enough.
        vm.warp(block.timestamp + 2 * MONTH);
        vm.prank(ben);
        k.pay{value: 1 ether}(id, 1);
        vm.expectRevert(Kitty.NotAllowed.selector);
        _claim(id, ben, 0.5 ether);
        vm.prank(ben);
        k.pay{value: 2 ether}(id, 2);
        assertEq(k.getMember(id, ben).paidThrough, 4);
        vm.prank(ana);
        k.pay{value: 3 ether}(id, 3);
        _claim(id, ben, 0.5 ether);

        // At most 12 months ahead; the amount must match.
        vm.expectRevert(Kitty.BadAmount.selector);
        vm.prank(ben);
        k.pay{value: 13 ether}(id, 13);
        vm.expectRevert(Kitty.BadAmount.selector);
        vm.prank(ben);
        k.pay{value: 1 ether}(id, 2);
        vm.prank(ben);
        k.pay{value: 12 ether}(id, 12);
        vm.expectRevert(Kitty.BadAmount.selector);
        vm.prank(ben);
        k.pay{value: 1 ether}(id, 1);
        vm.expectRevert(Kitty.NotAllowed.selector);
        vm.prank(eve);
        k.pay{value: 1 ether}(id, 1);
    }

    function test_waitBeforeFirstClaim() public {
        Kitty.FundInput memory i = _in(address(0), 1 ether);
        i.waitPeriods = 2;
        vm.prank(ana);
        uint256 id = k.create(i);
        address[] memory o = new address[](1);
        o[0] = ben;
        vm.prank(ana);
        k.invite(id, o);
        _join(id, ana);
        _join(id, ben);
        vm.expectRevert(Kitty.NotNow.selector);
        _claim(id, ben, 0.1 ether);
        vm.warp(block.timestamp + MONTH);
        vm.prank(ben);
        k.pay{value: 1 ether}(id, 1);
        vm.prank(ana);
        k.pay{value: 1 ether}(id, 1);
        vm.expectRevert(Kitty.NotNow.selector);
        _claim(id, ben, 0.1 ether);
        vm.warp(block.timestamp + MONTH);
        vm.prank(ben);
        k.pay{value: 1 ether}(id, 1);
        vm.prank(ana);
        k.pay{value: 1 ether}(id, 1);
        _claim(id, ben, 0.1 ether);
    }

    function test_lateJoinerOwnsWhatTheyPaid() public {
        address[] memory o = new address[](2);
        (o[0], o[1]) = (ben, cai);
        uint256 id = _kitty(o);
        uint256 c = _claim(id, ben, 0.75 ether);
        _vote(c, ana, true);
        _vote(c, cai, true);
        assertEq(k.getFund(id).pot, 2.25 ether);
        address[] memory d = new address[](1);
        d[0] = dee;
        vm.prank(ana);
        k.invite(id, d);
        _join(id, dee);
        assertApproxEqAbs(k.shareOf(id, dee), 1 ether, 2);
        assertApproxEqAbs(k.shareOf(id, ana), 0.75 ether, 2);
        // Only members who joined before a claim was filed can vote on it, even in the same second.
        vm.warp(block.timestamp + 1);
        uint256 c2 = _claim(id, cai, 0.5 ether);
        assertEq(k.getClaim(c2).voters, 3);
        address[] memory e = new address[](1);
        e[0] = eve;
        vm.prank(ana);
        k.invite(id, e);
        _join(id, eve);
        vm.expectRevert(Kitty.NotAllowed.selector);
        _vote(c2, eve, true);
        _vote(c2, dee, true);
    }

    function test_leavingBeforePayoutKeepsYourWholeShare() public {
        uint256 id = _four();
        uint256 c = _claim(id, ben, 1 ether);
        _vote(c, cai, true);
        _vote(c, ana, true);
        // dee disagrees and leaves while the vote is still open, with a full quarter of 4.
        uint256 before = dee.balance;
        vm.prank(dee);
        k.leave(id);
        assertEq(dee.balance - before, 1 ether);
        vm.warp(block.timestamp + 3 days);
        k.settle(c);
        // 2 of the 3 who could vote said yes; the cap is now a quarter of 3.
        assertEq(uint8(k.getClaim(c).state), uint8(Kitty.ClaimState.Paid));
        assertEq(k.getClaim(c).paid, 0.75 ether);
        assertEq(k.getFund(id).pot, 2.25 ether);
    }

    function test_theCapLimitsClaims() public {
        uint256 id = _four();
        assertEq(k.maxClaim(id), 1 ether);
        vm.expectRevert(Kitty.BadAmount.selector);
        _claim(id, ben, 1 ether + 1);
        vm.expectRevert(Kitty.BadAmount.selector);
        _claim(id, ben, 0);
        uint256 c = _claim(id, ben, 1 ether);
        _vote(c, cai, true);
        _vote(c, dee, true);
        // ana leaves; the pot is now 3 and a quarter of it is 0.75, which is what ben gets.
        vm.prank(ana);
        k.leave(id);
        vm.warp(block.timestamp + 3 days);
        uint256 before = ben.balance;
        k.settle(c);
        assertEq(k.getClaim(c).paid, 0.75 ether);
        assertEq(ben.balance - before, 0.75 ether - 0.00375 ether);
    }

    function test_closingByVoteOrAdmin() public {
        uint256 id = _four();
        uint256 c = _claim(id, ben, 1 ether);
        vm.prank(ana);
        k.voteClose(id);
        vm.prank(ben);
        k.voteClose(id);
        assertFalse(k.getFund(id).closed); // 2 of 4 isn't more than half
        vm.expectRevert(Kitty.NotAllowed.selector);
        vm.prank(ben);
        k.voteClose(id);
        vm.prank(cai);
        k.voteClose(id);
        assertTrue(k.getFund(id).closed);

        vm.expectRevert(Kitty.NotNow.selector);
        vm.prank(dee);
        k.pay{value: 1 ether}(id, 1);
        vm.expectRevert(Kitty.NotNow.selector);
        _claim(id, cai, 0.1 ether);
        vm.expectRevert(Kitty.NotNow.selector);
        _vote(c, cai, true);
        vm.warp(block.timestamp + 3 days);
        k.settle(c);
        assertEq(uint8(k.getClaim(c).state), uint8(Kitty.ClaimState.Rejected));
        address[4] memory all = [ana, ben, cai, dee];
        for (uint256 i; i < 4; ++i) {
            vm.prank(all[i]);
            k.leave(id);
        }
        assertEq(address(k).balance, 0);
        assertEq(k.getFund(id).pot, 0);

        // The admin can close one too; only the admin.
        uint256 id2 = _four();
        vm.expectRevert(Kitty.NotAllowed.selector);
        vm.prank(ben);
        k.close(id2);
        vm.prank(ana);
        k.close(id2);
        assertTrue(k.getFund(id2).closed);
        vm.expectRevert(Kitty.NotNow.selector);
        vm.prank(ana);
        k.close(id2);
    }

    function test_leavingCanTipTheCloseVote() public {
        uint256 id = _four();
        vm.prank(ana);
        k.voteClose(id);
        vm.prank(ben);
        k.voteClose(id);
        vm.prank(cai);
        k.leave(id); // 2 of the 3 left have voted
        assertTrue(k.getFund(id).closed);
    }

    function test_invitesRemovalAndRejoining() public {
        uint256 id = _four();
        vm.expectRevert(Kitty.NotAllowed.selector);
        vm.prank(eve);
        k.join{value: 1 ether}(id);
        address[] memory e = new address[](1);
        e[0] = eve;
        vm.expectRevert(Kitty.NotAllowed.selector);
        vm.prank(ben);
        k.invite(id, e);
        vm.prank(ana);
        k.invite(id, e);
        vm.prank(ana);
        k.uninvite(id, eve);
        vm.expectRevert(Kitty.NotAllowed.selector);
        vm.prank(eve);
        k.join{value: 1 ether}(id);
        vm.expectRevert(Kitty.NotAllowed.selector);
        vm.prank(dee);
        k.join{value: 1 ether}(id); // already in
        vm.prank(ana);
        k.invite(id, e);
        vm.expectRevert(Kitty.BadAmount.selector);
        vm.prank(eve);
        k.join{value: 0.5 ether}(id);
        _join(id, eve);
        assertEq(k.fundsOf(eve).length, 1);

        // ana removes cai, who has a claim open: cai gets his share and the claim ends.
        uint256 c = _claim(id, cai, 1 ether);
        uint256 before = cai.balance;
        vm.prank(ana);
        k.remove(id, cai);
        assertEq(cai.balance - before, 1 ether);
        assertEq(uint8(k.getClaim(c).state), uint8(Kitty.ClaimState.Withdrawn));
        vm.expectRevert(Kitty.NotAllowed.selector);
        vm.prank(ana);
        k.remove(id, cai);

        // Re-invited a month later, he starts again from that month.
        vm.warp(block.timestamp + MONTH);
        address[] memory cc = new address[](1);
        cc[0] = cai;
        vm.prank(ana);
        k.invite(id, cc);
        _join(id, cai);
        Kitty.Member memory m = k.getMember(id, cai);
        assertEq(m.paidThrough, 2);
        assertEq(m.joinedPeriod, 1);
        assertEq(k.shareOf(id, cai), 1 ether);
        assertEq(k.fundsOf(cai).length, 1);

        // The admin can hand over.
        vm.prank(ana);
        k.setAdmin(id, eve);
        vm.expectRevert(Kitty.NotAllowed.selector);
        vm.prank(ana);
        k.invite(id, cc);
        assertEq(k.getFund(id).admin, eve);
    }

    function test_needsSomeoneToVote() public {
        vm.prank(ana);
        uint256 id = k.create(_in(address(0), 1 ether));
        _join(id, ana);
        vm.expectRevert(Kitty.NotAllowed.selector);
        _claim(id, ana, 0.1 ether);
    }

    function test_coinKittiesAndTaxedCoins() public {
        Coin coin = new Coin();
        vm.prank(ana);
        uint256 id = k.create(_in(address(coin), 100e18));
        address[] memory o = new address[](1);
        o[0] = ben;
        vm.prank(ana);
        k.invite(id, o);
        address[2] memory who = [ana, ben];
        for (uint256 i; i < 2; ++i) {
            coin.mint(who[i], 1000e18);
            vm.startPrank(who[i]);
            coin.approve(address(k), type(uint256).max);
            vm.expectRevert(Kitty.BadAmount.selector);
            k.join{value: 1}(id);
            k.join(id);
            vm.stopPrank();
        }
        vm.warp(block.timestamp + 1);
        uint256 c = _claim(id, ben, 50e18);
        _vote(c, ana, true);
        assertEq(coin.balanceOf(ben), 950e18); // no fee on coins
        assertEq(coin.balanceOf(address(k)), 150e18);

        TaxCoin tax = new TaxCoin();
        vm.prank(ana);
        uint256 t = k.create(_in(address(tax), 100e18));
        tax.mint(ana, 1000e18);
        vm.startPrank(ana);
        tax.approve(address(k), type(uint256).max);
        vm.expectRevert(Kitty.BadAmount.selector);
        k.join(t);
        vm.stopPrank();
    }

    function test_createRules() public {
        Kitty.FundInput memory i = _in(address(0), 1 ether);
        vm.startPrank(ana);
        i.dues = 0;
        vm.expectRevert(Kitty.BadTerms.selector);
        k.create(i);
        i = _in(address(0), 1 ether);
        i.period = 1 days - 1;
        vm.expectRevert(Kitty.BadTerms.selector);
        k.create(i);
        i.period = 90 days + 1;
        vm.expectRevert(Kitty.BadTerms.selector);
        k.create(i);
        i = _in(address(0), 1 ether);
        i.votePeriod = 15 days;
        vm.expectRevert(Kitty.BadTerms.selector);
        k.create(i);
        i = _in(address(0), 1 ether);
        i.capBps = 5_001;
        vm.expectRevert(Kitty.BadTerms.selector);
        k.create(i);
        i.capBps = 499;
        vm.expectRevert(Kitty.BadTerms.selector);
        k.create(i);
        i = _in(address(0), 1 ether);
        i.waitPeriods = 13;
        vm.expectRevert(Kitty.BadTerms.selector);
        k.create(i);
        i = _in(address(0xBEEF), 1 ether);
        vm.expectRevert(Kitty.BadTerms.selector);
        k.create(i);
        i = _in(address(0), 1 ether);
        i.name = "";
        vm.expectRevert(Kitty.BadText.selector);
        k.create(i);
        i.name = string(new bytes(61));
        vm.expectRevert(Kitty.BadText.selector);
        k.create(i);
        i = _in(address(0), 1 ether);
        i.about = string(new bytes(601));
        vm.expectRevert(Kitty.BadText.selector);
        k.create(i);
        vm.stopPrank();
        vm.expectRevert(Kitty.BadFund.selector);
        k.getFund(0);
        vm.expectRevert(Kitty.BadClaim.selector);
        k.getClaim(0);
    }

    function test_walletsThatRefuseOrBurnGasCantBlockAnything() public {
        Wallet w = new Wallet();
        vm.deal(address(w), 10 ether);
        vm.prank(ana);
        uint256 id = k.create(_in(address(0), 1 ether));
        address[] memory o = new address[](2);
        (o[0], o[1]) = (address(w), ben);
        vm.prank(ana);
        k.invite(id, o);
        _join(id, ana);
        _join(id, ben);
        w.exec(address(k), 1 ether, abi.encodeCall(Kitty.join, (id)));
        vm.warp(block.timestamp + 1);
        bytes memory ret = w.exec(address(k), 0, abi.encodeCall(Kitty.claim, (id, 0.5 ether, "Repairs")));
        uint256 c = abi.decode(ret, (uint256));
        w.setMode(2);
        _vote(c, ana, true);
        _vote(c, ben, true); // pays at once; the wallet burns the gas, so it waits
        assertEq(k.owed(address(w), address(0)), 0.4975 ether);
        vm.prank(ana);
        k.remove(id, address(w));
        uint256 owedNow = k.owed(address(w), address(0));
        assertGt(owedNow, 0.4975 ether);
        w.setMode(0);
        address[] memory tokens = new address[](1);
        uint256 before = address(w).balance;
        k.withdraw(address(w), tokens);
        assertEq(address(w).balance - before, owedNow);
        vm.expectRevert(Kitty.NothingOwed.selector);
        k.withdraw(address(w), tokens);
    }

    function test_feeIsFixedPerKitty() public {
        uint256 id = _four();
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, ana));
        vm.prank(ana);
        k.setFee(100);
        vm.prank(owner);
        k.setFee(200);
        vm.expectRevert(Kitty.InvalidConfig.selector);
        vm.prank(owner);
        k.setFee(201);
        assertEq(k.getFund(id).feeBps, 50);
        vm.prank(ben);
        uint256 id2 = k.create(_in(address(0), 1 ether));
        assertEq(k.getFund(id2).feeBps, 200);
    }

    /// Random joins, payments, claims, votes and departures: the contract always holds exactly the pot plus what's
    /// owed, nobody's share adds up to more than the pot, and once everyone has left, nothing is left behind.
    function testFuzz_everythingAddsUp(uint8[24] calldata ops, uint8 cap, uint64 dues) public {
        Kitty.FundInput memory i = _in(address(0), uint128(bound(dues, 1e9, 5 ether)));
        i.capBps = uint16(bound(cap, 500, 5000));
        vm.prank(ana);
        uint256 id = k.create(i);
        address[] memory people = new address[](6);
        for (uint256 j; j < 6; ++j) {
            people[j] = address(uint160(0x40 + j));
        }
        vm.prank(ana);
        k.invite(id, people);
        uint256 d = i.dues;
        uint256 out;
        for (uint256 s; s < ops.length; ++s) {
            address p = people[ops[s] % 6];
            uint256 action = (ops[s] / 6) % 7;
            Kitty.Member memory m = k.getMember(id, p);
            if (action == 0 && !m.active) {
                if (!m.invited) {
                    address[] memory one = new address[](1);
                    one[0] = p;
                    vm.prank(ana);
                    k.invite(id, one);
                }
                vm.prank(p);
                k.join{value: d}(id);
                vm.warp(block.timestamp + 1);
            } else if (action == 1 && m.active && m.paidThrough < k.currentPeriod(id) + 10) {
                vm.prank(p);
                k.pay{value: d * 2}(id, 2);
            } else if (action == 2 && m.active) {
                uint256 cap_ = k.maxClaim(id);
                vm.prank(p);
                try k.claim(id, uint128(cap_), "x") {} catch {}
            } else if (action == 3 || action == 4) {
                uint256 n = k.claimCount();
                if (n > 0) {
                    vm.prank(p);
                    try k.vote(n - 1, action == 3) {} catch {}
                }
            } else if (action == 5 && m.active) {
                uint256 before = p.balance;
                vm.prank(p);
                k.leave(id);
                out += p.balance - before;
            } else if (action == 6) {
                vm.warp(block.timestamp + 4 days);
                uint256 n = k.claimCount();
                if (n > 0) try k.settle(n - 1) {} catch {}
            }
            Kitty.Fund memory f = k.getFund(id);
            assertEq(address(k).balance, f.pot);
            (,, uint256[] memory shares) = k.getMembers(id);
            uint256 sum;
            for (uint256 j; j < shares.length; ++j) {
                sum += shares[j];
            }
            assertLe(sum, f.pot);
            assertGe(sum + shares.length, f.pot);
        }
        (address[] memory left,,) = k.getMembers(id);
        for (uint256 j; j < left.length; ++j) {
            vm.prank(left[j]);
            k.leave(id);
        }
        Kitty.Fund memory g = k.getFund(id);
        assertEq(g.pot, 0);
        assertEq(g.units, 0);
        assertEq(address(k).balance, 0);
        assertGe(g.paidIn, g.paidOut);
    }
}
