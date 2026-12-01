# Design

## Structure

Each backend module (`backend/src/modules/*.js`) has three parts:

- **repo**: the only code that talks to Postgres through Drizzle
- **service**: the rules (cutoff, validation, billing), which receives the repo and other dependencies as arguments
- **router**: the HTTP endpoints, which call the service

Services never import the database directly, so unit tests pass in mocked repos.
`src/server.js` is the one place where real repos, gateways and config are wired together.

```mermaid
classDiagram
  class BillingService {
    +monthly(month)
    +forUser(month, userId)
  }
  class BillingStrategy {
    <<interface>>
    +charge(meals, mealRate)
  }
  class PerMealStrategy
  class FixedPlusMealStrategy {
    -fixed
  }
  BillingStrategy <|.. PerMealStrategy
  BillingStrategy <|.. FixedPlusMealStrategy
  BillingService --> BillingStrategy

  class PaymentService {
    +pay(userId, payment)
  }
  class PaymentGateway {
    <<interface>>
    +pay(amount, reference)
  }
  class CashGateway
  class BkashAdapter {
    -client
  }
  class BkashClient {
    +createPayment(request)
  }
  PaymentGateway <|.. CashGateway
  PaymentGateway <|.. BkashAdapter
  BkashAdapter --> BkashClient
  PaymentService --> PaymentGateway

  class EventEmitter {
    +on(event, listener)
    +emit(event, payload)
  }
  MealService --> EventEmitter : emits meal toggled
  PaymentService --> EventEmitter : emits payment recorded
  ActivityLog ..> EventEmitter : subscribes
```

## Design patterns

| Pattern | Category | Where |
| --- | --- | --- |
| Singleton | Creational | `db/index.js` `getDb()` |
| Factory | Creational | `billing.js` `createBillingStrategy()` |
| Adapter | Structural | `payments.js` `BkashAdapter` |
| Strategy | Behavioral | `billing.js` `PerMealStrategy`, `FixedPlusMealStrategy` |
| Observer | Behavioral | `lib/events.js`, `activity.js` `subscribeActivity()` |

### Singleton: one database pool

**Problem:** every module needs the database. If each one created its own `pg.Pool`, the app would
open several pools and could run out of Postgres connections.
**Rejected alternative:** opening a new connection per request. Simple, but it pays the connection
setup cost on every request and has no upper limit on connections.

### Factory: building the billing strategy

**Problem:** the billing rule comes from config (`BILLING_STRATEGY`). Something has to turn that
string into the right object, and the service should not contain that `switch`.
**Rejected alternative:** creating the strategy with `new` directly in `server.js`. It works for two
strategies, but then an unknown config value fails silently instead of with a clear error at startup.

### Adapter: bKash payments

**Problem:** the payment service expects every gateway to have `pay({ amount, reference })`.
bKash's checkout API uses `createPayment()`, string amounts with two decimals, and its own status values.
**Rejected alternative:** calling the bKash client directly inside `PaymentService` with an
`if (method === 'bkash')` branch. Every new gateway would mean editing and retesting the service.

### Strategy: billing rules

**Problem:** halls bill differently. Some charge only per meal, others add a fixed charge for the cook
and gas. The rule may change between semesters.
**Rejected alternative:** an `if/else` on the billing type inside `monthly()`. Each new rule would touch
the code that already works, and the calculation and the rule could not be tested separately.

### Observer: activity log

**Problem:** the manager wants a feed of what happens across modules. If meals, payments and
notices each wrote to the activity table, logging would be tangled into every module.
**Rejected alternative:** calling `activityRepo.add()` from each service. It couples every module to
logging, and a failure to write the log could fail the user's real action. With the observer, a log
failure is caught and reported without affecting the publisher.
