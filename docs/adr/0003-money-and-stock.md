# ADR 0003 — Centavos, VAT-inclusive prices, reserved stock

**Status:** accepted (Phase 1/2 boundary)

## Context

v1 stored prices as floating-point pesos, decremented stock when an order row was created,
and never released stock if payment was abandoned. PHP checkout also needs a VAT breakdown
for receipts.

## Decision

- All money is an integer number of **centavos** (`priceCentavos`, `totalCentavos`).
- Listed prices are **VAT-inclusive**. At 12%, `net = round(total * 100 / 112)` and
  `vat = total - net`; the receipt shows both.
- Stock is reserved when checkout starts (`stock_reservations`, Phase 2), converted to a
  stock movement on payment, and released after a 30-minute TTL by a scheduled job.
- Order totals are recomputed server-side; client totals are display-only.

## Alternatives considered

- **Decimal columns.** Correct, but every language and JSON boundary needs a decimal
  library; integer centavos is simpler and exact at PHP scale.
- **Decrement on order creation.** v1's behaviour; causes permanent stock loss.
- **No reservation, check at payment.** Allows overselling during checkout.

## Consequences

- Formatting and API types must be explicit about centavos; the client formatter divides by
  100 exactly once.
- Reservation expiry needs a scheduler and an audit trail.
- VAT math needs tests for rounding and discount allocation.
