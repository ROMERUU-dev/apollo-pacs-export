# Apollo desktop package handoff — M3/M4-H1

Built from `ROMERUU-dev/apollo-reception-macos` branch `integration/macos-unified`
at commit `ad1bb80`.

H1 replaces H0: `@apollo/bridge-contract` now ships Ajv validators precompiled
at build time, so importing it never calls `new Function`. H0 crashed the
portal under the production CSP (`script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'`).

SHA-256:

```
50a7698557edbd4eb89c5f0f29ae3bc37632f41e859cfe810eeefdfdeec2824c  apollo-bridge-client-0.1.0.tgz
8d6d6ba06c879564d5ab082d5a3a091004b4ea70198592459621b3b78dd9c7ff  apollo-bridge-contract-0.1.0.tgz
d07d6571eaab955326096050816cd0b9ee8bda21d443a6e5119455bc765ab0a5  apollo-hardware-mock-0.1.0.tgz
f421e21b409dbcb2a57b9d2ae8347d5b36c92d917da89c49dc59a1bd70f8ea56  apollo-react-integration-0.2.0.tgz
eb246c9c8b9db4f558bffb457e4fe4371daee1f6aac4f24aa36790088ca7f43a  apollo-receipt-core-0.1.0.tgz
```
