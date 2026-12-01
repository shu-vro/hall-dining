# Design

## Structure

Each backend module (`backend/src/modules/*.js`) has three parts:

- **repo**: the only code that talks to Postgres through Drizzle
- **service**: the rules (cutoff, validation, pricing, balance checks), which receives the repo and other dependencies as arguments
- **router**: the HTTP endpoints, which call the service

Services never import the database directly, so unit tests pass in mocked repos.
`src/server.js` is the one place where real repos, gateways and config are wired together.

```mermaid
classDiagram
  class TokenService {
    +status(userId)
    +buy(userId, kind, options)
    +kitchen(date)
    +createFest(managerId, fest)
  }
  class Pricing {
    <<interface>>
    +price(selection)
  }
  class PerMealPricing {
    -rate
  }
  class FlatPricing {
    -amount
  }
  Pricing <|.. PerMealPricing
  Pricing <|.. FlatPricing
  TokenService ..> Pricing : createPricing(kind)

  class WalletService {
    +recharge(userId, request)
    +review(managerId, id, decision)
    +transfer(userId, request)
    +history(userId, filters)
  }
  class PaymentGateway {
    <<interface>>
    +pay(amount, reference)
  }
  class BkashAdapter {
    -client
  }
  class BkashClient {
    +createPayment(request)
  }
  PaymentGateway <|.. BkashAdapter
  BkashAdapter --> BkashClient
  WalletService --> PaymentGateway

  class Ledger {
    +moveMoney(tx, entry)
    +lockWallets(tx, ids)
  }
  TokenService --> Ledger
  WalletService --> Ledger

  class EventEmitter {
    +on(event, listener)
    +emit(event, payload)
  }
  TokenService --> EventEmitter : token purchased
  WalletService --> EventEmitter : recharged, transferred
  ActivityLog ..> EventEmitter : subscribes
```

## Design patterns

| Pattern | Category | Where |
| --- | --- | --- |
| Singleton | Creational | `db/index.js` `getDb()` |
| Factory | Creational | `pricing.js` `createPricing()` |
| Adapter | Structural | `gateways.js` `BkashAdapter` |
| Strategy | Behavioral | `pricing.js` `PerMealPricing`, `FlatPricing` |
| Observer | Behavioral | `lib/events.js`, `activity.js` `subscribeActivity()` |

### Singleton: one database pool

**Problem:** every module needs the database. If each one created its own `pg.Pool`, the app would
open several pools and could run out of Postgres connections.
**Rejected alternative:** opening a new connection per request. Simple, but it pays the connection
setup cost on every request and has no upper limit on connections.

### Factory: picking the token price rule

**Problem:** a regular token, a guest token and a fest coupon are priced differently, and the rates
come from the settings table at the moment of purchase. Something has to turn the token kind and
current settings into the right pricing object.
**Rejected alternative:** building the pricing object inline in `TokenService.buy()`. The service
would then know every pricing class, and an unknown kind would not fail in one obvious place.

### Adapter: bKash recharge

**Problem:** the wallet service expects every gateway to have `pay({ amount, reference })`.
bKash's checkout API uses `createPayment()`, string amounts with two decimals, and its own status values.
**Rejected alternative:** calling the bKash client directly inside `WalletService` with bKash-specific
code. Adding Nagad or a card gateway would mean editing and retesting the service.

### Strategy: token pricing

**Problem:** meal and guest tokens cost a rate per meal (lunch, dinner or both); a fest coupon costs one
flat price. More kinds may come (for example a discounted iftar token).
**Rejected alternative:** an `if/else` on the kind inside `buy()`. Each new kind would touch code that
already handles money, and the price rules could not be tested on their own.

### Observer: activity log

**Problem:** the manager wants a feed of what happens across modules. If tokens, wallet and
notices each wrote to the activity table, logging would be tangled into every module.
**Rejected alternative:** calling `activityRepo.add()` from each service. It couples every module to
logging, and a failure to write the log could fail the user's real action. With the observer, a log
failure is caught and reported without affecting the publisher.
