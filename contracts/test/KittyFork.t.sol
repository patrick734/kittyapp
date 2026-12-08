// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test, console2} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {KittyFeeVault} from "../src/KittyFeeVault.sol";
import {Kitty} from "../src/Kitty.sol";

interface IJointly {
    function create(string calldata name, address[] calldata members, uint8 threshold) external returns (address);
}

interface IJointWallet {
    function proposeCall(address to, uint256 value, bytes calldata data, uint256 life, string calldata note)
        external
        returns (uint256);
    function approve(uint256 id, bool run) external;
}

/// On a fork of Elysium: a live 2-of-3 Jointly shared wallet runs a HYPE kitty and is a member of it (through its own
/// proposals), files a claim that the other members approve, and is paid; a $ROOM kitty pays a claim and its members
/// leave with their shares. Skipped unless ELYSIUM_RPC_URL is set.
///   ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz forge test --match-contract KittyFork -vv
contract KittyForkTest is Test {
    address constant ROOM = 0x431387f7f22370553B15cC561cD325CFd0b70ac1;
    IJointly constant JOINTLY = IJointly(0x89D9d5288fD0e095cc9785a5B93DA0FCA05725B7);

    function setUp() public {
        string memory url = vm.envOr("ELYSIUM_RPC_URL", string(""));
        if (bytes(url).length == 0) vm.skip(true);
        vm.createSelectFork(url);
    }

    function _run(IJointWallet w, address a, address b, address to, uint256 value, bytes memory data) internal {
        vm.prank(a);
        uint256 id = w.proposeCall(to, value, data, 1 days, "");
        vm.prank(b);
        w.approve(id, true);
    }

    function _in(address token, uint128 dues) internal pure returns (Kitty.FundInput memory i) {
        i.token = token;
        i.dues = dues;
        i.period = 30 days;
        i.votePeriod = 3 days;
        i.capBps = 2_500;
        i.name = "Club fund";
    }

    function test_kitty() public {
        KittyFeeVault vault = new KittyFeeVault(address(this), makeAddr("treasury"));
        Kitty k = new Kitty(address(this), payable(address(vault)), 50);

        address[] memory m = new address[](3);
        (m[0], m[1], m[2]) = (makeAddr("a"), makeAddr("b"), makeAddr("c"));
        IJointWallet w = IJointWallet(JOINTLY.create("Club", m, 2));
        vm.deal(address(w), 5 ether);
        _run(w, m[0], m[1], address(k), 0, abi.encodeCall(Kitty.create, (_in(address(0), 1 ether))));
        assertEq(k.getFund(0).admin, address(w));
        address[] memory inv = new address[](2);
        (inv[0], inv[1]) = (makeAddr("ben"), makeAddr("cai"));
        _run(w, m[1], m[2], address(k), 0, abi.encodeCall(Kitty.invite, (0, inv)));
        _run(w, m[0], m[2], address(k), 1 ether, abi.encodeCall(Kitty.join, (0)));
        for (uint256 i; i < 2; ++i) {
            vm.deal(inv[i], 2 ether);
            vm.prank(inv[i]);
            k.join{value: 1 ether}(0);
        }
        assertEq(k.getFund(0).pot, 3 ether);
        vm.warp(block.timestamp + 1);
        _run(w, m[0], m[1], address(k), 0, abi.encodeCall(Kitty.claim, (0, 0.5 ether, "Club roof repair")));
        uint256 before = address(w).balance;
        for (uint256 i; i < 2; ++i) {
            vm.prank(inv[i]);
            k.vote(0, true);
        }
        assertEq(uint8(k.getClaim(0).state), uint8(Kitty.ClaimState.Paid));
        assertEq(address(w).balance - before, 0.4975 ether);
        assertEq(address(vault).balance, 0.0025 ether);
        assertEq(k.owed(address(w), address(0)), 0);
        console2.log("shared wallet got (HYPE e18):", address(w).balance - before);

        // A $ROOM kitty: a claim is paid, then everyone leaves with their share.
        address ana = makeAddr("ana");
        vm.prank(ana);
        uint256 rid = k.create(_in(ROOM, 100_000 ether));
        address[] memory who = new address[](2);
        (who[0], who[1]) = (makeAddr("h1"), makeAddr("h2"));
        vm.prank(ana);
        k.invite(rid, who);
        address[3] memory all = [ana, who[0], who[1]];
        for (uint256 i; i < 3; ++i) {
            deal(ROOM, all[i], 200_000 ether);
            vm.startPrank(all[i]);
            IERC20(ROOM).approve(address(k), type(uint256).max);
            k.join(rid);
            vm.stopPrank();
        }
        vm.warp(block.timestamp + 1);
        vm.prank(who[0]);
        uint256 c = k.claim(rid, 75_000 ether, "Hospital bill");
        vm.prank(ana);
        k.vote(c, true);
        vm.prank(who[1]);
        k.vote(c, true);
        assertEq(IERC20(ROOM).balanceOf(who[0]), 175_000 ether);
        for (uint256 i; i < 3; ++i) {
            vm.prank(all[i]);
            k.leave(rid);
        }
        assertEq(IERC20(ROOM).balanceOf(address(k)), 0);
        assertEq(IERC20(ROOM).balanceOf(ana), 175_000 ether);
        assertEq(address(k).balance, k.getFund(0).pot);
    }
}
