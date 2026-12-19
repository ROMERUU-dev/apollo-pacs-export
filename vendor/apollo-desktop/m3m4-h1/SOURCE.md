# Apollo desktop package handoff — M3/M4-H1

Built from `ROMERUU-dev/apollo-reception-macos` branch `feature/belstrel-caja-print`
at commit `0d93b58`.

H1 replaces H0: `@apollo/bridge-contract` now ships Ajv validators precompiled
at build time, so importing it never calls `new Function`. H0 crashed the
portal under the production CSP (`script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'`).

SHA-256:

```
314a8130d2d2f7c695dc391f9668cfadef993a37c4983bf2204e9412c3c0bfc1  apollo-bridge-client-0.1.0.tgz
8d6d6ba06c879564d5ab082d5a3a091004b4ea70198592459621b3b78dd9c7ff  apollo-bridge-contract-0.1.0.tgz
e89d5cd7f3dd70c135188edd3936b3b56bd9f9f54efa4fab821809c36c2b49a0  apollo-hardware-mock-0.1.0.tgz
f421e21b409dbcb2a57b9d2ae8347d5b36c92d917da89c49dc59a1bd70f8ea56  apollo-react-integration-0.2.0.tgz
eb246c9c8b9db4f558bffb457e4fe4371daee1f6aac4f24aa36790088ca7f43a  apollo-receipt-core-0.1.0.tgz
```
