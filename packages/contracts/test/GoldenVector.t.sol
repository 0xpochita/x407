// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {Test} from "forge-std/Test.sol";
import {X407Circle} from "../src/X407Circle.sol";
import {X407Bundles} from "../src/X407Bundles.sol";
import {MockUSD} from "../src/MockUSD.sol";
import {IX407Circle} from "../src/interfaces/IX407Circle.sol";
import {IX407Bundles} from "../src/interfaces/IX407Bundles.sol";

contract GoldenVectorTest is Test {
    function test_sharedVector() public {
        string memory json = vm.readFile("./test/fixtures/voucher-bundle.json");
        vm.chainId(296);
        MockUSD token = new MockUSD();
        X407Circle instance = new X407Circle(address(token), IX407Circle.Params(8000, 0, 0, 100000000000), 300, 180, 180, address(0));
        address target = vm.parseJsonAddress(json, ".circle");
        vm.etch(target, address(instance).code);
        IX407Circle.Voucher memory v = IX407Circle.Voucher(uint64(vm.parseJsonUint(json,".epoch")),vm.parseJsonAddress(json,".debtor"),vm.parseJsonAddress(json,".creditor"),vm.parseJsonUint(json,".cumulative"),uint64(vm.parseJsonUint(json,".nonce")));
        assertEq(X407Circle(target).voucherDigest(v), vm.parseJsonBytes32(json,".voucherDigest"));
        X407Bundles bundle = new X407Bundles(target);
        IX407Bundles.Bundle memory b;
        b.epoch=v.epoch; b.parties=new address[](2); b.parties[0]=v.debtor; b.parties[1]=v.creditor;
        b.legs=new IX407Bundles.Leg[](1); b.legs[0]=IX407Bundles.Leg(v.debtor,v.creditor,v.cumulative,v.nonce,""); b.salt=vm.parseJsonBytes32(json,".salt");
        assertEq(bundle.termsHashOf(b),vm.parseJsonBytes32(json,".termsHash"));
    }
}
