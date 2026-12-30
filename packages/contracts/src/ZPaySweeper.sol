// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

interface IERC20Balance {
    function balanceOf(address account) external view returns (uint256);
}

/// @title ZPay deposit wallet
/// @notice Cloned (EIP-1167) once per payment. Whatever it holds can only ever be
///         sent to its collector (the merchant's cold wallet), so sweeping is
///         permissionless and no private key is needed on the payment server.
contract ZPayDepositWallet {
    address public immutable factory;
    address public collector;

    error NotFactory();
    error AlreadyInitialized();
    error TransferFailed(address token);

    constructor() {
        factory = msg.sender;
    }

    function initialize(address collector_) external {
        if (msg.sender != factory) revert NotFactory();
        if (collector != address(0)) revert AlreadyInitialized();
        collector = collector_;
    }

    /// @notice Sends the full balance of each token, then any native coin, to the collector.
    function sweep(address[] calldata tokens) external {
        address to = collector;
        for (uint256 i = 0; i < tokens.length; i++) {
            address token = tokens[i];
            uint256 amount = IERC20Balance(token).balanceOf(address(this));
            if (amount == 0) continue;
            // transfer(address,uint256); tolerate tokens that return nothing (USDT).
            (bool ok, bytes memory data) = token.call(abi.encodeWithSelector(0xa9059cbb, to, amount));
            if (!ok || (data.length != 0 && !abi.decode(data, (bool)))) revert TransferFailed(token);
        }
        uint256 balance = address(this).balance;
        if (balance > 0) {
            (bool ok, ) = to.call{value: balance}("");
            if (!ok) revert TransferFailed(address(0));
        }
    }

    receive() external payable {}
}

/// @title ZPay sweeper factory
/// @notice Deposit addresses are counterfactual: predict(collector, salt) is known
///         before anything is deployed. The collector is bound into the CREATE2 salt,
///         so nobody can redirect funds sent to a predicted address.
contract ZPaySweeper {
    address public immutable implementation;

    event Swept(address indexed wallet, address indexed collector, bytes32 indexed salt);

    error ZeroCollector();
    error DeployFailed();

    constructor() {
        implementation = address(new ZPayDepositWallet());
    }

    function walletSalt(address collector, bytes32 salt) public pure returns (bytes32) {
        return keccak256(abi.encode(collector, salt));
    }

    function _proxyCode() internal view returns (bytes memory) {
        return abi.encodePacked(
            hex"3d602d80600a3d3981f3363d3d373d3d3d363d73",
            implementation,
            hex"5af43d82803e903d91602b57fd5bf3"
        );
    }

    function proxyCodeHash() public view returns (bytes32) {
        return keccak256(_proxyCode());
    }

    function predict(address collector, bytes32 salt) public view returns (address) {
        bytes32 digest = keccak256(abi.encodePacked(bytes1(0xff), address(this), walletSalt(collector, salt), proxyCodeHash()));
        return address(uint160(uint256(digest)));
    }

    function deploy(address collector, bytes32 salt) public returns (address wallet) {
        if (collector == address(0)) revert ZeroCollector();
        wallet = predict(collector, salt);
        if (wallet.code.length == 0) {
            bytes memory code = _proxyCode();
            bytes32 finalSalt = walletSalt(collector, salt);
            address created;
            assembly {
                created := create2(0, add(code, 0x20), mload(code), finalSalt)
            }
            if (created == address(0) || created != wallet) revert DeployFailed();
            ZPayDepositWallet(payable(wallet)).initialize(collector);
        }
    }

    /// @notice Deploys (if needed) and sweeps a deposit wallet. Callable by anyone.
    function sweep(address collector, bytes32 salt, address[] calldata tokens) public {
        address wallet = deploy(collector, salt);
        ZPayDepositWallet(payable(wallet)).sweep(tokens);
        emit Swept(wallet, collector, salt);
    }

    function sweepMany(address collector, bytes32[] calldata salts, address[] calldata tokens) external {
        for (uint256 i = 0; i < salts.length; i++) sweep(collector, salts[i], tokens);
    }
}

/// @notice Test-only ERC-20 used by the integration tests.
contract ZPayTestToken {
    string public name = "Test USD";
    string public symbol = "TUSD";
    uint8 public decimals = 6;
    mapping(address => uint256) public balanceOf;
    event Transfer(address indexed from, address indexed to, uint256 value);

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
        emit Transfer(address(0), to, amount);
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
        emit Transfer(msg.sender, to, amount);
        return true;
    }
}
