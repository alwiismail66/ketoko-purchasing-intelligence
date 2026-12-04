# CORENEUS / TSM ERP — PURCHASING PLANNING
## LIVING RECONCILIATION — RENCANA PEMBELIAN PRODUK v0.3

| Metadata | Effective current position |
|---|---|
| Cut / timezone | **2026-11-05 · Asia/Jakarta** |
| Lifecycle | **ACTIVE PLANNING LIVING RECONCILIATION / NON-CANONICAL / LOCALLY REVIEWED CHECKPOINT / NOT IMPLEMENTATION READY** |
| Effective decision range | **55 numbered local topics through `LC-PUR-PLN-55`** |
| Active refinements | **`LC-PUR-PLN-07R:A` supersedes the old `LC-PUR-PLN-07` processing test; `LC-PUR-PLN-48R:A` supersedes `LC-PUR-PLN-48:A` for operational shortage display** |
| Latest confirmed batch | **`LC-PUR-PLN-48R:A`, `LC-PUR-PLN-53:A`, `LC-PUR-PLN-54:A`, `LC-PUR-PLN-55:A`** |
| UI composition decisions | **`LC-PUR-PLN-50:A`, `LC-PUR-PLN-51:A`, `LC-PUR-PLN-52:A`** |
| Formula preservation | **UNCHANGED:** `Pipeline = Cart + Sedang Dipesan`; `Estimasi Stok = Stok Saat Ini + Pipeline` |
| Purchasing dependency return | `OA-PUR-PLN-01` and `OA-PUR-PLN-02` remain **CLOSED FOR PLANNING SEMANTICS / READY FOR PURCHASING OWNER REVIEW** |
| Historical predecessor | v0.2 is preserved in Annex A as source/provenance; v0.2 itself contains the prior v0.1.1 predecessor |

> **CURRENT-STATE PRECEDENCE:** Read this v0.3 active head first. The Annex A v0.2 text is historical predecessor material. Where the old text conflicts with an active refinement in this head, the v0.3 refinement wins. This checkpoint does not invent schema/API, supplier-approval policy, stock/costing rules, Transfer legal rules, availability rules, GL/tax/journal, or technical concurrency/idempotency.

> **Owner boundary:** Planning may **consume and display** owner-authoritative downstream facts such as supplier request/confirmation and internal fulfillment state so that operators do not duplicate work. Planning does **not** own the Procurement, Receiving, Transfer, Inventory, Finance, or supplier-commitment workflows that create those facts.

---

# 1. Decisions confirmed after v0.2

The following user decisions are now part of the active Planning checkpoint:

```text
LC-PUR-PLN-07R:A
LC-PUR-PLN-47:A
LC-PUR-PLN-48:A        # historical intermediate; superseded by 48R below
LC-PUR-PLN-49:A
LC-PUR-PLN-50:A
LC-PUR-PLN-51:A
LC-PUR-PLN-52:A
LC-PUR-PLN-48R:A       # active refinement
LC-PUR-PLN-53:A
LC-PUR-PLN-54:A
LC-PUR-PLN-55:A
```

The previously confirmed `LC-PUR-PLN-43:A` through `LC-PUR-PLN-46:A` remain unchanged and continue to define fulfillment coverage and no-double-count stage continuity.

---

# 2. Active semantic refinements

## `LC-PUR-PLN-07R:A` — `Belum Diproses` is not equivalent to `Pipeline = 0`

The old simplistic test:

```text
Belum Diproses = Pipeline 0
```

is superseded for current operational meaning.

**Active meaning:** a need is `Belum Diproses` when it has **no active procurement process and no valid firm fulfillment coverage** for the relevant quantity.

Examples:

| Condition | `Belum Diproses`? |
|---|---|
| No Cart, active supplier request, confirmed incoming, or firm coverage | **Yes** |
| Quantity is active in Cart | **No** |
| Request has been sent to supplier and is awaiting confirmation | **No** |
| Supplier has confirmed applicable quantity | **No** |
| Quantity is validly covered at hub/internal fulfillment | **No** |
| Published Transfer / In Transit for the same need | **No** |
| Previous process validly fails/closes and the need becomes uncovered again | **Yes for the uncovered quantity** |

This does **not** redefine `Pipeline`.

## `LC-PUR-PLN-47:A` — supplier request awaiting confirmation is an explicit active process state

When buyer has actually sent a request/order intent to a supplier but the supplier has not yet confirmed applicable quantity, Planning may show an owner-authoritative state such as:

> **Menunggu Konfirmasi Supplier**

That quantity is:

```text
not Cart
not Confirmed Incoming
not Sedang Dipesan under LC-PUR-PLN-38
not an automatic addition to Pipeline
not branch stock
```

but it is an **active procurement process** and must remain visible so an operator do not unknowingly repeat the same work.

A draft/idea that has not actually crossed the owner-defined consequential boundary must not be fabricated as an active supplier request.

## `LC-PUR-PLN-48R:A` — `Masih Kurang` is operational new-work quantity

`LC-PUR-PLN-48:A` is superseded.

The primary `Masih Kurang` value on the operational Planning worklist answers:

> **How much relevant need currently has no active fulfillment process and therefore still needs a new action?**

Illustrative example:

```text
Min Stock                  10
Stok Saat Ini               2
Supplier Confirmed          5
Menunggu Konfirmasi         1
```

Operational display:

```text
Masih Kurang
2 pcs

1 pcs menunggu konfirmasi supplier
```

not:

```text
3 pcs
→ 2 jika supplier confirm
```

The waiting 1 pcs is **not converted into Confirmed Incoming** and is **not inserted into Pipeline/Estimasi Stok**. It only prevents the worklist from asking an operator to create a second action for the exact same active quantity.

This is a **semantic/worklist rule**, not an approved universal database/calculation formula. Exact implementation must preserve quantity lineage, owner authority, branch/SKU scope, and no-double-count behavior.

## `LC-PUR-PLN-49:A` — active procurement does not freeze or complete the row

An active purchase/supplier process does not automatically make a Product Group/SKU operationally complete.

Material facts may change while a process is active. For example, branch stock may fall because of sales or another authoritative stock event. Planning must revalidate against current facts and may surface **new residual need** even while an older quantity remains in Cart, supplier process, confirmed incoming, or internal fulfillment.

Therefore:

```text
active process ≠ whole row is done
```

If more quantity genuinely needs new action, the row remains actionable. The UI must expose existing active processes so any additional procurement is deliberate rather than a duplicate.

## `LC-PUR-PLN-53:A` — one quantity moves/splits across procurement stages; it is not duplicated

The same quantity moves traceably:

```text
Cart 5
→ request sent
Menunggu Konfirmasi Supplier 5
→ supplier confirms 3
Confirmed 3 + Menunggu Konfirmasi 2
```

Invalid active counting:

```text
Cart 5
+ Menunggu Supplier 5
+ Confirmed 3
```

History/provenance may retain prior stages, but active quantity must not be counted once per stage.

This extends the no-double-count continuity already confirmed in `LC-PUR-PLN-46:A` for fulfillment stages.

## `LC-PUR-PLN-54:A` — failed/closed active process returns uncovered quantity to actionable need

If an owner-authoritative supplier process is validly rejected, cancelled, short-closed, or otherwise ceases to cover a quantity, Planning revalidates and that quantity becomes actionable again if the need still exists.

Example:

```text
Before owner failure fact:
Masih Kurang        2
Menunggu Supplier   1

After valid owner rejection/closure:
Masih Kurang        3
Menunggu Supplier   0
```

Planning does not invent its own timeout or silently decide when a supplier request has failed.

## `LC-PUR-PLN-55:A` — `Prioritas` and `Masih Kurang` answer different questions

`Masih Kurang` is the **new-work quantity**.

`Prioritas` remains a **risk/urgency signal** and must not automatically be lowered merely because an unconfirmed supplier request exists.

A valid row may therefore be:

```text
P1
Masih Kurang: 0 pcs
10 pcs menunggu konfirmasi Supplier A
```

Meaning:

- no duplicate new procurement action is required for those same 10 pcs right now;
- risk remains high because stock may be empty/low and supplier has not confirmed supply;
- primary action may be `Lihat Proses` / `Tindak Lanjut`, not another blind purchase request.

The exact priority scoring/threshold remains governed by the already confirmed Planning priority semantics; this decision only prevents unconfirmed supplier work from being treated as certainty.

---

# 3. Existing formulas remain unchanged

The current confirmed formulas are still:

```text
Pipeline
= Cart
+ OutstandingConfirmedIncoming
```

```text
Estimasi Stok
= Stok Saat Ini
+ Pipeline
```

Where `OutstandingConfirmedIncoming` retains the `LC-PUR-PLN-38` meaning: applicable remaining **supplier-confirmed** incoming that has not been validly fulfilled/cancelled.

The following are deliberately **not silently inserted** into those formulas:

- supplier request awaiting confirmation;
- hub/internal coverage;
- draft distribution plan;
- Published Transfer;
- In Transit;
- any invented availability assumption.

Those states may still affect **operational duplicate-work suppression / `Masih Kurang`** when they represent a valid active fulfillment path, without pretending they are the same fact as confirmed supplier incoming or branch stock.

---

# 4. Effective Group table UI contract

## `LC-PUR-PLN-50:A` — default visible columns

Default Product Group table composition:

```text
Prioritas
Product Group
Penjualan
Stok
Min
Cart
Proses Supplier
Pemenuhan Internal
Masih Kurang
Aksi
```

`Estimasi Stok` and `Estimasi Belanja` remain valid information but are **not default-visible**.

## `LC-PUR-PLN-51:A` — `Penjualan` combines quantity + movement as one cell

`Penjualan` uses:

- sales quantity as primary information;
- Movement classification as supporting metadata, e.g. `Cepat`, `Sedang`, `Lambat`.

The default cell should not become a mini-card; baseline target is one primary value plus at most one supporting metadata item.

## `LC-PUR-PLN-52:A` — Estimasi columns are optional, not deleted

`Estimasi Stok` and `Estimasi Belanja` are hidden by default but remain accessible through the table column chooser/detail where appropriate.

The aggregate estimated-spend summary may remain visible above the table as **advisory planning information**.

This does not supersede the existing business semantics for either concept.

## Cart remains a dedicated compact column

The accepted UI direction keeps `Cart` separate from `Proses Supplier` rather than merging both into one dense `Proses Pembelian` cell.

Reasoning captured by this checkpoint:

- Cart is a local Planning state and a direct operand of `Pipeline`;
- a compact numeric Cart column supports vertical scanability;
- supplier process cells can then focus on `menunggu konfirmasi`, `dikonfirmasi`, supplier identity/context;
- this avoids one cell becoming a mini-dashboard when Cart and supplier process coexist for different quantity portions.

The table may still have a global/header Cart summary; row-level Cart quantity and global Cart summary are different levels of information, not invalid duplication.

## `Proses Supplier`

Default cell intent:

```text
primary: current supplier process quantity/state
supporting: supplier identity/context when useful
```

Examples:

```text
5 dikonfirmasi · 1 menunggu
Supplier A
```

or:

```text
4 menunggu konfirmasi
Supplier B
```

The UI label `pending` is avoided because users may interpret it as “tertahan”. Preferred user-facing language is **Menunggu Konfirmasi Supplier** / **menunggu konfirmasi**.

## `Pemenuhan Internal`

This is the table-level family for owner-authoritative fulfillment after/beside supplier procurement, for example:

```text
5 di Pusat · 3 In Transit
Dari Pusat
```

or a source Stock Place when relevant.

The single column is a compact presentation family, not a claim that Hub Coverage, Distribution Plan, Published Transfer, In Transit, and destination stock are the same business state. `LC-PUR-PLN-44:A` remains authoritative about their distinction.

## `Masih Kurang`

Primary value = quantity needing a **new action now**.

Supporting metadata may expose active uncertainty/risk without turning it into confirmed supply, e.g.:

```text
2 pcs
1 menunggu supplier
```

Avoid making a conservative confirmed-only shortage the large primary number if that would cause the operator to repeat work already active elsewhere.

---

# 5. Scenario oracles for the refined model

These are semantic desk simulations, not executed software tests.

## `PLN-OPS-01` — Cart prevents duplicate new work

```text
Min = 10
Stok = 2
Cart = 5
```

The 5 in Cart is active Planning work. The operator must not be prompted to create another action for the same 5. Residual new work is based on the remaining uncovered quantity.

## `PLN-OPS-02` — Cart moves to supplier request

Before submit:

```text
Cart = 5
Menunggu Supplier = 0
```

After the same 5 is validly sent into the supplier process:

```text
Cart = 0
Menunggu Supplier = 5
```

not both active at 5.

`Pipeline` may decrease because unconfirmed supplier request is not `Sedang Dipesan`, while operational duplicate-work suppression continues through the explicit active supplier-process state.

## `PLN-OPS-03` — partial supplier confirmation

```text
Request originally sent = 5
Supplier confirms = 3
Still waiting = 2
```

Active representation may be:

```text
Confirmed Incoming = 3
Menunggu Konfirmasi = 2
```

The same original 5 is not counted again as Cart.

## `PLN-OPS-04` — current stock falls while supplier work is active

Initial:

```text
Min = 10
Stok = 5
Menunggu Supplier = 5
```

If authoritative stock falls to 2 while the supplier process is still active, Planning must revalidate. The same 5 remains active work, but new residual need may appear because the business requirement changed.

This directly preserves `LC-PUR-PLN-49:A` and the existing stale/revalidation rule `BR-PUR-PLN-09`.

## `PLN-OPS-05` — supplier rejects part

Before rejection:

```text
Masih Kurang = 2
Menunggu Supplier = 1
```

After owner-authoritative rejection/short-close of that 1:

```text
Masih Kurang = 3
Menunggu Supplier = 0
```

No manual “reset” is required as a Planning business concept; exact technical event propagation remains implementation-owned.

## `PLN-OPS-06` — zero new work can still be P1

```text
Stok = 0
Min = 10
Menunggu Supplier = 10
Confirmed Incoming = 0
Masih Kurang = 0
```

A high priority such as P1 may still be correct because stock risk is unresolved. The row should emphasize follow-up rather than duplicate ordering.

## `PLN-OPS-07` — internal coverage and supplier process may coexist by portion

A need may legitimately be split across stages, for example:

```text
2 = firm Hub Coverage
3 = Supplier Confirmed Incoming
1 = Menunggu Supplier
2 = still uncovered/new work
```

Each portion must retain lineage; no quantity is counted once per stage. `Masih Kurang` is the uncovered/new-work portion, not a sum of every stage.

---

# 6. Supersession and non-decisions

## Superseded

```text
LC-PUR-PLN-07 old operational test
→ superseded by LC-PUR-PLN-07R:A

LC-PUR-PLN-48:A confirmed-only shortage as primary worklist number
→ superseded by LC-PUR-PLN-48R:A
```

The superseded decisions remain historical evidence and should not be deleted from provenance.

## Explicitly not decided here

This checkpoint does **not** define:

- exact DB fields or state enums;
- API/event contracts;
- whether Procurement uses RFQ/PO/request object names in implementation;
- supplier confirmation evidence mechanics beyond consuming owner truth;
- timeout/escalation rules for unanswered supplier requests;
- exact priority formula changes;
- reservation semantics;
- availability calculation;
- Receiving discrepancy rules;
- Transfer legal/intercompany treatment;
- GL/AP/tax/payment behavior;
- technical locking/versioning/idempotency.

---

# 7. Visual/design evidence status

A regenerated Group Page mockup was produced after `LC-PUR-PLN-50–52` to inspect column density.

**Important:** the mockup is **design evidence only**. Its row quantities are not authoritative scenario/oracle data. A later review found that the example LCD iPhone X row combined Cart, confirmed supplier quantity, and waiting quantity in a way that was numerically ambiguous/inconsistent for business validation.

Therefore:

- use the mockup for layout/density/column placement discussion;
- do **not** use its numeric row values as a business rule;
- the next regeneration should use scenario fixtures from Section 5 of this v0.3 head.

Visual QA remains required before the Group Page is considered final UI evidence.

---

# 8. Current maturity / checkpoint result

| Area | v0.3 result |
|---|---|
| Planning need / Cart semantics | **LOCALLY MATURE** |
| Supplier request vs confirmed incoming distinction | **LOCALLY CONFIRMED** |
| Anti-duplicate work across Cart → supplier request → confirmation | **LOCALLY CONFIRMED at semantic level** |
| Fulfillment coverage / internal stages | **LOCALLY CONFIRMED** |
| `Masih Kurang` operational meaning | **LOCALLY CONFIRMED via `48R`** |
| Priority vs work quantity separation | **LOCALLY CONFIRMED** |
| Group table default column composition | **LOCALLY CONFIRMED; visual QA pending** |
| Exact implementation/data model | **NOT READY / NOT INVENTED** |
| Purchasing owner umbrella `Q-PUR-04R` | **REMAINS PURCHASING-OWNED OPEN unless Purchasing separately closes it** |

No new local Open Question is created by this checkpoint.

---

# 9. Source transition / verification checklist

After this v0.3 file is uploaded/retrieved as Project Source, verify at minimum:

```text
LC-PUR-PLN-07R:A
LC-PUR-PLN-43:A
LC-PUR-PLN-46:A
LC-PUR-PLN-47:A
LC-PUR-PLN-48R:A
LC-PUR-PLN-50:A
LC-PUR-PLN-52:A
LC-PUR-PLN-53:A
LC-PUR-PLN-55:A
OA-PUR-PLN-01
OA-PUR-PLN-02
```

If retrieval confirms those sections and the predecessor Annex is intact, v0.3 is the recommended **single active Planning source** and v0.2 may be retired from the active Project Source list while retained offline/archive for provenance.

Independent Purchasing, Transfer, Inventory, Product, Finance, Organization/Workforce, POS/Service, Foundation, UX, Anti-Patterns and Frontend sources remain separate owner documents.

---

# 10. Continuity Record

```text
Local decision namespace       : LC-PUR-PLN
Numbered topic range           : 01–55
Active refinements             : 07R, 48R
Superseded active semantics    : old 07 test, intermediate 48 presentation
Local open decision count      : 0 at this checkpoint
Formula status                 : Pipeline / Estimasi Stok unchanged
Local action boundary          : Planning owns through Cart; downstream states are consumed/displayed owner facts
Group table direction          : confirmed semantics; visual QA pending
Cross-domain dependencies      : remain owner-governed
Canonical status               : NON-CANONICAL
Implementation status          : NOT IMPLEMENTATION READY
Checkpoint status              : SAFE TO UPLOAD / VERIFY / REPLACE v0.2 AS ACTIVE PLANNING SOURCE
```

**END — ACTIVE v0.3 CHECKPOINT HEAD**

---

# ANNEX A — HISTORICAL PREDECESSOR v0.2

The following is the complete prior v0.2 checkpoint preserved for lossless provenance. Read the active v0.3 head above first.

# CORENEUS / TSM ERP — PURCHASING PLANNING
## LIVING RECONCILIATION — RENCANA PEMBELIAN PRODUK v0.2

| Metadata | Effective current position |
|---|---|
| Cut / timezone | **2026-11-04 · Asia/Jakarta** |
| Lifecycle | **ACTIVE PLANNING LIVING RECONCILIATION / NON-CANONICAL / LOCALLY REVIEWED / READY FOR PURCHASING OWNER RETURN / NOT IMPLEMENTATION READY** |
| Effective local decisions | **46 LOCAL CONFIRMED: `LC-PUR-PLN-01–46` / 0 local Open** |
| Latest targeted refinement | **`LC-PUR-PLN-43:A` through `LC-PUR-PLN-46:A`** |
| Purchasing dependency return | `OA-PUR-PLN-01` and `OA-PUR-PLN-02` **CLOSED FOR PLANNING SEMANTICS / READY FOR PURCHASING OWNER REVIEW** |
| Purchasing owner state | `Q-PUR-04R2:A` bounded Confirmed; **`Q-PUR-04R:D` remains Purchasing-owned Open until Purchasing accepts/finishes its remaining owner gates** |
| Formula preservation | **UNCHANGED:** `Pipeline = Cart + Sedang Dipesan`; `Estimasi Stok = Stok Saat Ini + Pipeline` |
| Historical predecessor | v0.1.1 is preserved below only as historical source/provenance |

> **CURRENT-STATE PRECEDENCE:** Read this active head first. The embedded v0.1.1 body below is historical predecessor text and still says 42 decisions; that old counter is superseded by this v0.2 head. `LC-PUR-PLN-01–42` remain unchanged. No schema/API, stock formula, Transfer rule, Inventory availability rule, permission, Finance posting, tax or journal is created here.

> **Project Source transition:** after upload/retrieval verification, this v0.2 is the recommended single active Planning source and may replace v0.1.1 as an active Project Source entry. Keep v0.1.1 archived offline. Independent Purchasing, Transfer, Inventory, Product, Finance, Organization, Foundation and Access sources remain separate.

---

# 1. Targeted dependency closure — actual user decisions

User confirmed:

```text
LC-PUR-PLN-43:A
LC-PUR-PLN-44:A
LC-PUR-PLN-45:A
LC-PUR-PLN-46:A
```

## `LC-PUR-PLN-43:A` — Cakupan Pemenuhan is orthogonal

Planning represents **Cakupan Pemenuhan / Fulfillment Coverage** per branch/SKU separately from:

```text
Stok Saat Ini
Pipeline
Estimasi Stok
```

It answers:

> “Berapa kebutuhan cabang ini yang sudah memiliki jalur pemenuhan nyata, walaupun belum menjadi stok cabang?”

It is **not** branch stock and is **not** a new arithmetic operand automatically added into `Pipeline` or `Estimasi Stok`.

**Status:** LOCAL CONFIRMED.

## `LC-PUR-PLN-44:A` — Truthful fulfillment stage

Planning distinguishes the current stage of each covered portion:

```text
Supplier Confirmed Incoming
→ Diterima di Pusat / Hub Coverage
→ Rencana Distribusi
→ Published Transfer
→ In Transit
→ Authoritative Branch Stock
```

Guardrails:

```text
Diterima di Pusat ≠ stok cabang
Rencana Distribusi ≠ Transfer aktual
Published Transfer ≠ In Transit
In Transit ≠ stok destination
Physical receipt ≠ automatically Available Stock
```

One need may have different quantity portions at different stages.

**Status:** LOCAL CONFIRMED.

## `LC-PUR-PLN-45:A` — Firm central coverage prevents double-buy

Explicit **firm central coverage** continues to prevent Purchase Planning from recommending a new purchase for the covered quantity after supplier outstanding has been fulfilled into the hub.

This does **not**:
- increase branch `Stok Saat Ini`;
- increase `Pipeline`;
- increase `Estimasi Stok`;
- fabricate a Transfer;
- fabricate destination availability.

A draft `Rencana Distribusi` alone is not sufficient to create new firm coverage when no valid underlying coverage/commitment exists.

**Status:** LOCAL CONFIRMED.

## `LC-PUR-PLN-46:A` — Same fulfillment quantity moves stage; no double counting

The same fulfillment quantity **moves or splits across stages**; it is not independently added once per stage.

Invalid:

```text
5 supplier incoming
+ 5 hub coverage
+ 5 published transfer
+ 5 in transit
= 20
```

Valid stage continuity:

```text
5 Supplier Incoming
→ receipt hub
5 Hub Coverage
→ publish
5 Published Transfer
→ dispatch
5 In Transit
→ receipt destination
5 Authoritative Branch Stock
```

Partial movement example:

```text
Original firm coverage = 5

2 = Hub Coverage
3 = In Transit
----------------
same fulfillment total = 5
```

After destination authoritatively receives 2 of the 3 In Transit:

```text
2 = Authoritative Branch Stock
1 = In Transit
2 Hub Coverage
```

No stage may duplicate the same active portion.

**Status:** LOCAL CONFIRMED.

---

# 2. Formula preservation and planning interpretation

The existing confirmed formulas remain unchanged:

```text
Pipeline
= Cart
+ OutstandingConfirmedIncoming
```

```text
EstimasiStok
= StokSaatIni
+ Pipeline
```

`OutstandingConfirmedIncoming` retains `LC-PUR-PLN-38` meaning: remaining supplier-confirmed incoming not yet received/cancelled.

`Cakupan Pemenuhan` is **not silently inserted into either formula**.

The new semantic rule is:

> a quantity that is already covered by valid firm central fulfillment must not be recommended for purchase again merely because it has left supplier-outstanding stage but has not yet become authoritative branch stock.

Exact technical calculation expression, persistence and event mechanics remain unapproved.

---

# 3. Scenario audit / acceptance oracles

These are desk-level semantic oracles, not executed software tests.

## `PLN-XPUR-01` — partial supplier confirmation

Need:

```text
A = 5
B = 4
C = 3
Total = 12
```

Supplier confirms 8 and Purchasing explicitly reviews beneficiary coverage:

```text
A = 5
B = 3
C = 0
```

Required Planning truth:

- 5 for A and 3 for B may be `Supplier Confirmed Incoming`;
- remaining B need = 1 remains uncovered;
- C need = 3 remains uncovered;
- do not auto-proportion the 8;
- no branch stock is created.

**Result:** PASS PRINCIPLE.

## `PLN-XPUR-02` — partial hub receipt

From confirmed incoming A5/B3, hub physically receives only 5 while 3 remain supplier-outstanding.

Illustrative factual split after owner evidence:

```text
A:
  3 Hub Coverage
  2 Supplier Confirmed Incoming

B:
  2 Hub Coverage
  1 Supplier Confirmed Incoming
```

Planning must not count hub + supplier portions twice. Total covered quantities remain A5/B3.

**Result:** PASS PRINCIPLE / exact receiving allocation owner-provided.

## `PLN-XPUR-03` — draft distribution does not create fake Transfer

A has firm Hub Coverage 5. A draft Rencana Distribusi proposes 5 to A.

Required:

- may show stage/context `Rencana Distribusi`;
- branch stock remains 0;
- Transfer is not yet published;
- no additional 5 is created;
- original firm coverage remains one 5-unit fulfillment lineage.

**Result:** PASS PRINCIPLE.

## `PLN-XPUR-04` — published Transfer partial

A firm coverage = 5. Only 3 are published for Transfer; 2 stay at hub.

Required:

```text
3 Published Transfer
2 Hub Coverage
----------------
5 same total fulfillment coverage
```

No destination stock yet.

**Result:** PASS PRINCIPLE.

## `PLN-XPUR-05` — dispatch and partial destination receipt

The 3 published units are officially dispatched:

```text
3 In Transit
2 Hub Coverage
```

Destination then actually receives 2:

```text
2 Authoritative Branch Stock
1 In Transit
2 Hub Coverage
```

Transfer owner may have multiple receipt events; remaining quantity stays In Transit/unresolved until received/resolved. Inventory remains owner of on-hand/available eligibility.

**Result:** PASS PRINCIPLE.

## `PLN-XPUR-06` — beneficiary coverage change before/after Transfer commitment

Original:

```text
A = 5
B = 3
```

Purchasing reviews a change to:

```text
A = 3
B = 5
```

Required:

- preserve original → revised beneficiary history;
- only owner-valid unbound coverage may move freely;
- a published Transfer is an existing Transfer commitment and is not silently stolen/reassigned;
- after dispatch, Transfer recovery/reroute semantics govern;
- Planning revalidates stale coverage rather than rewriting historical facts.

**Result:** PASS PRINCIPLE / owner-gated for exact permitted revision.

## `PLN-XPUR-07` — hub damaged/held goods

A hub receipt exists, but some units are damaged/held and Inventory/Purchasing owner truth does not yet establish that they remain valid firm fulfillment.

Required:

- Planning does not invent Available Stock;
- Planning does not assume damaged/held goods still satisfy branch need;
- owner-returned coverage truth may remain, reduce, become unresolved, or later be replaced by confirmed supplier replacement;
- material change triggers stale/revalidation behavior.

**Result:** PASS PRINCIPLE / Inventory `OA-G03-2/3` remains owner-gated.

---

# 4. Purchasing dependency answers

## `OA-PUR-PLN-01`

**Question:** How does Planning represent multiple-branch needs already covered by central purchasing when goods have not yet reached the branches?

**Planning owner answer: CLOSED FOR PLANNING SEMANTICS.**

Use per-branch/SKU **Cakupan Pemenuhan / Fulfillment Coverage**.

It:
- preserves explicit beneficiary coverage;
- prevents duplicate new-buy recommendation for valid firm covered quantity;
- remains separate from branch stock, Pipeline and Estimasi Stok;
- changes/splits stage as real owner facts progress;
- is revalidated when beneficiary, supply, receipt, Transfer or Inventory truth changes.

## `OA-PUR-PLN-02`

**Question:** How does Planning distinguish supplier incoming, hub receipt, distribution plan, published Transfer, In Transit, and actual branch stock?

**Planning owner answer: CLOSED FOR PLANNING SEMANTICS.**

Planning distinguishes:

```text
Supplier Confirmed Incoming
Hub/Pusat Received Coverage
Rencana Distribusi
Published Transfer
In Transit
Authoritative Branch Stock
```

The same quantity moves/splits across these stages and is never counted once per stage.

---

# 5. Return packet to Purchasing for `Q-PUR-04R`

## Planning-owned closure result

```text
Planning LC-PUR-PLN-43–46 : LOCAL CONFIRMED
OA-PUR-PLN-01             : CLOSED FOR PLANNING SEMANTICS
OA-PUR-PLN-02             : CLOSED FOR PLANNING SEMANTICS
Planning consumer return  : READY FOR PURCHASING OWNER REVIEW
```

### Purchasing may safely consume these facts

1. Explicit branch beneficiary coverage can remain visible after supplier outstanding has ended at hub receipt.
2. That coverage does not mean the branch has physical stock.
3. Draft Distribution is not Transfer.
4. Published Transfer is commitment, not In Transit.
5. Dispatch produces In Transit according to Transfer owner truth.
6. Destination receipt becomes Inventory-owned physical/on-hand/availability truth.
7. Same fulfillment quantity moves/splits stage and must not be double counted.
8. Existing Planning `Pipeline` and `Estimasi Stok` formulas are not silently expanded.
9. Firm central coverage can suppress duplicate purchase recommendation outside those formulas.
10. Material owner changes cause stale/revalidation, not silent rewrite.

### What Planning does NOT close

Planning does not decide:
- universal supplier-obligation discharge;
- original versus replacement supplier-outstanding formula;
- held/damaged on-hand or Available eligibility;
- Transfer legal-entity policy;
- Transfer revision/reroute permission;
- Inventory posting;
- Finance/AP/GL/tax;
- technical concurrency/idempotency.

Therefore:

```text
Q-PUR-04R:D remains Purchasing-owned.
```

Purchasing can now perform its own targeted closure review. It must not claim the Planning dependency is still unanswered, but it may keep `Q-PUR-04R` Open if its remaining Purchasing/Inventory/Transfer owner gates are still material.

---

# 6. Maturity after targeted closure

| Area | Current status |
|---|---|
| Original Planning core `01–42` | **UNCHANGED / LOCAL CONFIRMED** |
| Central fulfillment coverage | **LOCALLY MATURE** |
| Logistics stage distinction | **LOCALLY MATURE** |
| Anti-double-buy after hub receipt | **LOCALLY MATURE at semantic level** |
| Cross-stage double-count prevention | **LOCALLY MATURE at semantic level** |
| Purchasing dependency OA-PUR-PLN-01/02 | **CLOSED FOR PLANNING SEMANTICS** |
| Exact technical calculation/event implementation | **NOT READY / Architecture-owned** |
| Inventory held/available | **OWNER-GATED** |
| Transfer cross-legal entity | **OPEN in Transfer owner** |
| Unified Purchasing closure | **PURCHASING OWNER REVIEW REQUIRED** |

**Verdict:** no additional generic Planning business batch is justified now. Resume Planning only if Purchasing, Transfer, Inventory or implementation review returns a concrete conflict/business ambiguity.

---

# 7. Source governance

This v0.2 should become the active Planning source after retrieval verification.

Verify retrieval of:
- inherited `LC-PUR-PLN-38`;
- new `LC-PUR-PLN-43`;
- new `LC-PUR-PLN-46`;
- `OA-PUR-PLN-01`;
- `OA-PUR-PLN-02`.

Only after that, retire v0.1.1 from the active Project Source set. Keep the predecessor offline for audit.

Do not retire independent Purchasing v0.10, Transfer v0.5.1, Inventory v0.3, Product v0.9, Finance v1.7, Foundation, Organization or Access sources.

---

# ANNEX A — HISTORICAL PREDECESSOR v0.1.1

The body below is retained as historical provenance. Its `01–42` counter and “no pending decision” statement were correct at the 2026-10-30 cut but are superseded by the v0.2 active head above.

# Coreneus / TSM ERP — Purchasing Planning
## Legacy Reconciliation — Rencana Pembelian Produk

**File:** `Coreneus_Purchasing_Planning_Legacy_Reconciliation_Rencana_Pembelian_Produk_v0.1_2026-10-30.md`  
**Version:** v0.1.1  
**Date:** 2026-10-30 (Asia/Jakarta)  
**Source chat title:** `SOURCE CHAT TITLE — UNVERIFIED`  
**ID namespace:** `LC-PUR-PLN-*`  
**Status:** **NON-CANONICAL LEGACY RECONCILIATION INPUT / LOCALLY REVIEWED / READY FOR CROSS-CHAT RECONCILIATION / PENDING CROSS-CHAT RECONCILIATION**  
**Implementation status:** **NOT IMPLEMENTATION READY**  
**Primary local boundary:** **Purchase Planning → Cart**  

> This document consolidates the effective local decisions recovered and explicitly confirmed in the Rencana Pembelian Produk workstream. It is a local Purchasing Planning input for future cross-chat Purchasing/Receiving consolidation and Master Inventory & Costing reconciliation. It is **not** a Unified Purchasing final, canonical Procurement owner, production specification, database/API design, or accounting policy.

---

# 1. Executive Summary

The local workstream is sufficiently mature to define the **business semantics and UX boundary of Purchase Planning**.

The confirmed local workflow is:

```text
Select Scope Cabang
→ analyze/filter Product Groups
→ prioritize needs
→ open Product Group
→ review SKU/brand
→ choose Qty manually or via Auto Qty
→ Add to Cart per SKU
→ downstream sourcing / supplier grouping / PO handled outside this local owner
```

The Purchase Planning page answers:

> **“Produk/SKU apa yang perlu direncanakan untuk dibeli, untuk scope cabang mana, berapa kebutuhan stoknya, dan seberapa prioritas kebutuhan tersebut?”**

It does **not** itself answer:

> supplier final, commercial purchase pack/MOQ, approval authority, Purchase Order lifecycle, shipping instruction, actual receipt, stock posting, final acquisition cost, vendor AP, tax, accounting journal, or payment.

Core semantic boundaries:

```text
Planning recommendation ≠ committed purchase
Cart ≠ stock reservation
Cart ≠ Purchase Order
Outstanding incoming ≠ physical stock on hand
Ordered ≠ received
Received ≠ final acquisition cost
Purchase price estimate ≠ final supplier price
Purchase Order / receipt ≠ automatically AP
Estimated Stock ≠ authoritative Available Stock
Branch need provenance ≠ delivery/distribution instruction
```

Local decision set:

```text
LC-PUR-PLN-01 through LC-PUR-PLN-42
42 effective local decision identities
No pending local LC-PUR decision at this handoff cut
```

The local scope is **READY FOR CROSS-CHAT RECONCILIATION**, but **NOT implementation-ready** until downstream Purchasing/Receiving, Inventory/Product, Transfer, Finance, Access, Tax/Legal and technical contracts are reconciled.

---

# 2. Source, Scope, and Authority

## 2.1 Primary local source

- Historical/current Rencana Pembelian Produk conversation context.
- `Coreneus_Rencana_Pembelian_Produk_Checkpoint_InProgress_v0.2_2026-10-30.md`
- Prior v0.1 checkpoint preserved inside v0.2 for lineage.

The exact source-chat title could not be independently proven from the active source file, therefore this handoff uses:

```text
SOURCE CHAT TITLE — UNVERIFIED
```

## 2.2 Operating / supporting sources

- `Coreneus_Prompt_Rencana_Pembelian_Produk_Legacy_Risk_Review_v1.0.md`
- `Coreneus_Master_Vibe_Design_Context_Final_Confirmed_Audited_v1.0.1.md`
- `Coreneus_Global_UX_Rules_Final_Confirmed_Audited_v1.0.md`
- `Coreneus_Anti_Patterns_Design_Larangan_Final_Confirmed_Audited_v1.0.md`
- `Coreneus_Design_Decision_Log_Final_Confirmed_Audited_v1.0.2.md`
- Foundation Vol01–Vol06, especially Vol03 for data interaction/table/filter mechanics
- `Coreneus_Inventory_Costing_Master_Checkpoint_InProgress_v0.3_2026-10-29.md`
- `Coreneus_Finance_Accounting_Master_Checkpoint_InProgress_v1.7_2026-10-29.md`
- `Coreneus_Organization_Workforce_Unified_Design_Handoff_v0.2_2026-10-08.md`
- other domain owners only where explicitly relevant

## 2.3 Authority rule used

1. Canonical owner + active explicit refinement wins for the concern it owns.
2. Explicit user decisions in this workstream are `LOCAL CONFIRMED` **only for this local Purchase Planning scope**.
3. Global UX / Anti-Patterns constrain cross-system UX behavior but do not create Purchasing business rules.
4. Benchmarks, screenshots, mockups, code, prototypes and AI recommendations are evidence only.
5. Missing downstream owner facts remain `EXTERNAL DEPENDENCY`, `SOURCE REQUIRED`, or `CROSS-CHAT RECONCILIATION REQUIRED`.

---

# 3. Problem and Business Context

## 3.1 Operational problem

TSM needs a practical purchasing-planning surface that helps a purchasing/planning operator determine:

- what Product Groups need attention;
- which SKU/brand variants need replenishment;
- how branch scope affects need;
- what is physically out of stock vs merely below Min Stock;
- what quantity is recommended;
- what need is already represented in Cart or outstanding confirmed incoming;
- what should be purchased first when needs exceed available budget;
- and how to preserve planning provenance so the same need is not accidentally planned twice.

## 3.2 Primary object model used locally

Example:

```text
Product Group: LCD Vivo Y20
SKUs/brands:
- OGS
- LF
- INCELL
- ORI
```

Planning operates at Product Group for overview and at SKU/brand for Qty selection.

## 3.3 Actor / access boundary

The local workstream assumes a generic **purchasing/planning operator** as the user performing review and Cart preparation.

Exact roles, permissions, approval thresholds, separation of duties, branch authorization, and receiving authority are **not defined here**.

---

# 4. Effective Local Decision Register

## 4.1 Scope, Group/SKU structure, filters, and planning projection

| ID | Effective local decision | Status |
|---|---|---|
| `LC-PUR-PLN-01` | Rencana Pembelian is Purchase Planning; local workflow ends at Cart. Checkout/PO is downstream. | LOCAL CONFIRMED |
| `LC-PUR-PLN-02` | Main structure is Product Group → SKU/brand. | LOCAL CONFIRMED |
| `LC-PUR-PLN-03` | Scope Cabang supports one or multiple branches. | LOCAL CONFIRMED |
| `LC-PUR-PLN-04` | Base filtering includes Kondisi Stok, Periode Penjualan, Movement, and Belum Diproses. | LOCAL CONFIRMED |
| `LC-PUR-PLN-05` | `Pipeline = Cart + Sedang Dipesan`. | LOCAL CONFIRMED |
| `LC-PUR-PLN-06` | `Estimasi Stok = Stok Saat Ini + Pipeline`. | LOCAL CONFIRMED |
| `LC-PUR-PLN-07` | `Belum Diproses` means Pipeline = 0. | LOCAL CONFIRMED |
| `LC-PUR-PLN-08` | Min Stock supports Manual or Automatic mode; configuration belongs to Master Group Produk, not the planning page. | LOCAL CONFIRMED |
| `LC-PUR-PLN-09` | Sales period and branch scope affect automatic analysis. | LOCAL CONFIRMED |
| `LC-PUR-PLN-10` | Group detail shows SKU/brand and prioritizes higher-selling SKU in ordering. | LOCAL CONFIRMED |
| `LC-PUR-PLN-14` | No branch-distribution/allocation panel in SKU detail. | LOCAL CONFIRMED |
| `LC-PUR-PLN-15` | Quick Filters are shortcuts over normal filters, not a replacement filter system. | LOCAL CONFIRMED |
| `LC-PUR-PLN-27` | Movement thresholds are not hard-coded in this page; consume a governed Movement classification. | LOCAL CONFIRMED |
| `LC-PUR-PLN-32` | `Stok 0` means current physical stock in selected scope is zero, independent of Min Stock. | LOCAL CONFIRMED |
| `LC-PUR-PLN-37` | Quick Filters apply visible/editable normal-filter presets; no hidden filter state. | LOCAL CONFIRMED |

## 4.2 Qty and Cart interaction

| ID | Effective local decision | Status |
|---|---|---|
| `LC-PUR-PLN-11` | Qty supports manual +/-/input or user-invoked Auto Qty; recommendation remains editable. | LOCAL CONFIRMED |
| `LC-PUR-PLN-12` | Add to Cart is per SKU/row. | LOCAL CONFIRMED |
| `LC-PUR-PLN-13` | `Isi Semua Qty Otomatis` fills Qty inputs only; it does not automatically add to Cart. | LOCAL CONFIRMED |
| `LC-PUR-PLN-21` | Scope/period changes do not silently reset/overwrite prepared Qty; mark for review/recalculation. | LOCAL CONFIRMED |
| `LC-PUR-PLN-22` | `Isi Semua Qty Otomatis` fills only empty/0 Qty; it does not overwrite manual edits. | LOCAL CONFIRMED |
| `LC-PUR-PLN-29` | If SKU already exists in Cart, do not silently add/replace; show existing Qty, proposed addition and resulting Qty, then require explicit action. | LOCAL CONFIRMED |
| `LC-PUR-PLN-30` | Revalidate material planning facts before Add to Cart; if the recommendation materially changed, inform the user and do not silently overwrite chosen Qty. | LOCAL CONFIRMED |

## 4.3 Automatic Min Stock and Auto Qty

| ID | Effective local decision | Status |
|---|---|---|
| `LC-PUR-PLN-18` | Safety Stock is represented as Safety Days / Hari Cadangan. | LOCAL CONFIRMED |
| `LC-PUR-PLN-19` | Automatic Min Stock is rounded up per SKU before Group aggregation. | LOCAL CONFIRMED |
| `LC-PUR-PLN-23` | Average Daily Sales = selected-period sales / calendar days in selected period. | LOCAL CONFIRMED |
| `LC-PUR-PLN-24` | SKU with no selected-period sales history gets Auto recommendation 0 plus explicit no-history indication; demand is not invented. | LOCAL CONFIRMED |
| `LC-PUR-PLN-34` | Auto Qty represents stock need in base/stock-unit terms, not supplier MOQ/pack/UoM commercial rounding. | LOCAL CONFIRMED |
| `LC-PUR-PLN-35` | In multi-branch planning, calculate each branch independently per SKU, round per SKU per branch, then aggregate. | LOCAL CONFIRMED |

### Confirmed local conceptual formula

```text
AverageDailySalesSKU
= TotalSalesSKUInSelectedPeriod
  / CalendarDaysInSelectedPeriod
```

```text
AutomaticMinStockSKU
= CEIL(
    AverageDailySalesSKU
    × (LeadTimeDays + SafetyDays)
  )
```

For multi-branch scope:

```text
Need per branch/SKU
→ round per branch/SKU
→ aggregate selected branches
```

Planning pipeline:

```text
Pipeline
= Cart
+ OutstandingConfirmedIncoming
```

Planning projection:

```text
EstimasiStok
= StokSaatIni
+ Pipeline
```

Recommendation:

```text
AutoQty
= MAX(0, MinStock - EstimasiStok)
```

These formulas are **local confirmed Purchase Planning semantics**, not a statement about Inventory Available Stock, reservation, PO creation, or stock posting.

## 4.4 Manual Min Stock

| ID | Effective local decision | Status |
|---|---|---|
| `LC-PUR-PLN-20` | Manual Group Min Stock is allocated to SKU using SKU sales proportion in the selected period. | LOCAL CONFIRMED |
| `LC-PUR-PLN-31` | Manual Group Min Stock is configured per branch in Master Group Produk. | LOCAL CONFIRMED |

## 4.5 Branch provenance and Stock Place extensibility

| ID | Effective local decision | Status |
|---|---|---|
| `LC-PUR-PLN-17` | Cart preserves the planning branch scope that generated the Qty; this is provenance, not delivery instruction. | LOCAL CONFIRMED |
| `LC-PUR-PLN-25` | Multi-branch planning preserves each branch’s contribution to the total need. | LOCAL CONFIRMED |
| `LC-PUR-PLN-36` | Cart preserves minimum planning provenance: branch scope/contribution, analysis period, Auto recommendation at Add-to-Cart time, final user Qty, and sufficient analysis time/basis. | LOCAL CONFIRMED |
| `LC-PUR-PLN-40` | Do not hard-code 1 branch = 1 warehouse. Planning stock comes from Stock Place(s) that actually serve the selected scope according to owner mapping. | LOCAL CONFIRMED |

## 4.6 Status and priority semantics

| ID | Effective local decision | Status |
|---|---|---|
| `LC-PUR-PLN-16` | Red/yellow/green business meaning existed locally; exact mechanics refined by `LC-PUR-PLN-26`. | SUPERSEDED IN MECHANICS |
| `LC-PUR-PLN-26` | Status color follows adequacy versus Min Stock and pipeline stage, not merely existence of Cart/order. | LOCAL CONFIRMED |
| `LC-PUR-PLN-28` | Add distinct `Masih Kurang` status/Quick Filter; `Belum Diproses` remains Pipeline=0. | LOCAL CONFIRMED |
| `LC-PUR-PLN-39` | Use explainable P1/P2/P3 + Monitor priority tiers; use sales/movement for ranking inside tier; no opaque AI score. | LOCAL CONFIRMED |

Normal status mapping:

```text
RED / Masih Kurang
→ EstimasiStok < MinStock

YELLOW / Terpenuhi di Cart
→ EstimasiStok >= MinStock
→ Cart > 0

GREEN / Sudah Dipesan
→ EstimasiStok >= MinStock
→ Cart = 0
→ OutstandingConfirmedIncoming > 0

NEUTRAL / Stok Tercukupi
→ StokSaatIni >= MinStock
→ pipeline is not required to satisfy the minimum
```

Priority:

```text
P1
→ physical stockout
→ AND still below required need after pipeline

P2
→ on-hand > 0 but below Min Stock
→ AND still below required need after pipeline

P3
→ remaining lower-urgency replenishment shortage

Monitor
→ physical shortage/stockout exists
→ BUT current pipeline covers the need

No new buy recommendation
→ current physical stock is already sufficient
```

Critical state meaning must not depend on color alone.

## 4.7 Incoming / anti-double-order

| ID | Effective local decision | Status |
|---|---|---|
| `LC-PUR-PLN-38` | `Sedang Dipesan` used in planning means remaining/outstanding **confirmed incoming supply** not yet received/cancelled. It reduces remaining need and prevents duplicate ordering. | LOCAL CONFIRMED |

Important boundary:

```text
Ordered Qty ≠ Outstanding Incoming Qty
```

Example:

```text
Ordered 10
Received 6
Remaining authoritative incoming = 4
```

The Purchase Planning page consumes the authoritative remaining incoming fact. It does **not** define how Purchasing/Receiving derives it.

## 4.8 Supplier, estimated purchase price, and budget planning

| ID | Effective local decision | Status |
|---|---|---|
| `LC-PUR-PLN-33` | Supplier is not required before Add to Cart; supplier data may be informational if authoritative. | LOCAL CONFIRMED |
| `LC-PUR-PLN-41` | After Cart, downstream sourcing/review may suggest Supplier and group purchase lines by Supplier; Supplier can still be changed before commitment according to future Purchasing owner rules. | LOCAL CONFIRMED |
| `LC-PUR-PLN-42` | Planning may use Estimated Purchase Price/Spend with provenance and advisory budget prioritization; no silent Qty cuts or hard budget block from this local decision. | LOCAL CONFIRMED |

Conceptual estimate-source priority:

```text
1. valid current supplier price / agreement / quotation
2. relevant last purchase / direct-cost reference
3. UNKNOWN
```

Rules:

- fallback estimate must not be displayed as a guaranteed current supplier price;
- estimated spend may support budget simulation and prioritization;
- budget comparison is advisory at this local stage;
- hard/soft budget control, approval, commitment accounting and Finance consequences remain external-owner decisions.

---

# 5. Business Rules

## BR-PUR-PLN-01 — Planning recommendation is not a commitment

Auto Qty, Min Stock, priority, supplier suggestion and Estimated Purchase Price are planning aids. They do not themselves create a PO, stock reservation, receipt, cost, AP, payment or accounting posting.

## BR-PUR-PLN-02 — Physical stock and projected planning stock remain distinct

```text
Stok Saat Ini
≠ Estimasi Stok
≠ authoritative Available Stock
```

`Estimasi Stok` is a planning projection only.

## BR-PUR-PLN-03 — Outstanding confirmed incoming reduces duplicate demand

A need already covered by authoritative outstanding confirmed incoming is not recommended again merely because physical stock has not yet arrived.

The physical stockout may still remain visible as a real operational fact.

## BR-PUR-PLN-04 — Branch need is independently calculated

A selected multi-branch scope must preserve branch-level need and cannot silently net one branch’s requirement against another branch’s stock/rounding unless an external owner later supplies an explicit governed shared-stock rule that changes the applicable source facts.

## BR-PUR-PLN-05 — Planning provenance survives Cart

Cart retains enough planning lineage to answer:

> “Qty ini berasal dari kebutuhan scope mana dan rekomendasi apa pada saat dimasukkan?”

It does not turn branch provenance into shipping allocation.

## BR-PUR-PLN-06 — Manual edits remain user decisions

System recommendations must not silently overwrite meaningful manual Qty.

## BR-PUR-PLN-07 — Unknown is not zero

If no reliable purchase-price estimate exists, use `UNKNOWN`; do not coerce it to zero.

## BR-PUR-PLN-08 — Supplier pack/MOQ does not rewrite stock need

The local planning need may be 7 units even if a future supplier sells packs of 10. Commercial conversion belongs downstream.


## BR-PUR-PLN-09 — Material planning-input changes invalidate the previous recommendation basis

Any **authoritative material change** to the facts used by Purchase Planning invalidates the previous recommendation basis.

This includes, but is not limited to, authoritative changes to:

- physical/on-hand stock;
- outstanding confirmed incoming;
- Cart/pipeline quantity or provenance;
- applicable branch/Stock Place scope;
- selected analysis period;
- Min Stock / planning parameters;
- other owner-authoritative planning inputs that materially change the recommendation.

The source workflow may be Receiving, Transfer, Return/restock, Sale/consumption, Stock Adjustment, Stock Count, Service consumption, or another Inventory-authoritative movement. Purchase Planning does **not** need to own or interpret each source workflow; it consumes the latest authoritative facts.

Required behavior:

```text
old recommendation basis
→ material authoritative fact changes
→ previous recommendation becomes stale / needs recalculation
→ before Add to Cart, revalidate against current authoritative facts
→ show the changed recommendation when material
→ do NOT silently overwrite user-entered Qty
```

Example:

```text
Before:
Stok Saat Ini = 2
Min Stock     = 10
Auto Qty      = 8
User Qty      = 8

After authoritative receipt:
Stok Saat Ini = 7
Min Stock     = 10
Auto Qty baru = 3
User Qty      = 8
```

The UI must make the stale/recalculated state explicit and allow the user to review the new recommendation. The system must not silently change the user's `8` to `3`.

Important boundaries:

```text
PO created ≠ physical stock changed
Outstanding Incoming ≠ On-hand
Financial refund ≠ physical return/restock
Transfer request ≠ completed stock movement
```

Exact real-time/eventing/polling/locking/versioning/idempotency mechanisms remain Architecture-owned and are not defined by this local rule.

---

# 6. UI / Workflow Decisions

## 6.1 Group page — DESIGN-READY

Expected local design content:

- title/context for Rencana Pembelian;
- Cart summary/entry;
- Scope Cabang multi-select chips;
- Quick Filters;
- detailed filter controls;
- search;
- Product Group table/list-tabular view;
- sales sorting;
- stock / Min / Cart / outstanding incoming / Estimasi values;
- priority/status labels;
- Group → SKU drill-down;
- applied filters visible;
- data freshness/stale indication when material to purchase decision.

Recommended visual character follows Coreneus: operational, information-first, efficiently dense, not card-everywhere.

## 6.2 Group/SKU detail — DESIGN-READY

Expected local content:

- breadcrumb/context;
- Group identity;
- inherited selected branch scope;
- SKU/brand rows;
- sales / Movement context;
- physical stock, Min Stock, pipeline, Estimasi;
- Qty manual input / +/-;
- Auto Qty per row;
- `Isi Semua Qty Otomatis`;
- Add to Cart per row;
- explicit stale/recalculate state if analysis basis changes;
- explicit duplicate-Cart reconciliation when same SKU is already present.

Do **not** add a branch distribution panel here.

## 6.3 Quick Filter behavior

Example:

```text
Quick Filter: Stok 0 & Belum Diproses

applies:
Kondisi Stok = Stok 0
Belum Diproses = ON
```

The actual applied filters remain visible and user-editable.

## 6.4 Status accessibility

Red/yellow/green/neutral are semantic supplements.

Every material status also needs text/icon/shape/state support so color is not the sole carrier of meaning.

---

# 7. Rejected, Superseded, and Legacy Directions

| Historical direction | Effective treatment |
|---|---|
| Branch distribution/allocation panel in SKU detail | REJECTED / replaced by `LC-PUR-PLN-14` |
| Dedicated `Harus Dibeli` column as primary mechanic | NOT SELECTED; Auto Qty + priority/status used instead |
| One bulk Save/Add-to-Cart as the primary workflow | REJECTED; Add to Cart remains per SKU |
| Auto-fill recommendation without explicit user action | NOT SELECTED |
| Hidden Quick Filter state | PROHIBITED by `LC-PUR-PLN-37` + Global UX/Anti-Patterns |
| Estimated Stock presented as available/physical stock | REJECTED |
| Supplier mandatory before Cart | REJECTED by `LC-PUR-PLN-33` |
| Supplier pack/MOQ automatically changes planning need | REJECTED locally by `LC-PUR-PLN-34` |
| Last purchase price presented as guaranteed current price | REJECTED by estimate-provenance principle |
| Opaque AI purchase-priority score | REJECTED by `LC-PUR-PLN-39` |

---

# 8. Purchasing Planning Lifecycle / Document Boundaries

Only the following local lifecycle is confirmed:

```text
Planning analysis
→ choose/review recommended Qty
→ Add to Cart
```

The following is **boundary context**, not a locally finalized workflow:

```text
Cart
→ downstream sourcing/review
→ supplier grouping
→ RFQ / supplier decision if applicable
→ approval if applicable
→ PO / commercial commitment
→ supplier shipping / incoming
→ Receiving
→ Inventory/Costing facts
→ supplier bill / AP
→ payment
```

Do not collapse these stages.

Explicit invariants:

```text
Purchase Plan ≠ Purchase Requisition
Purchase Requisition ≠ Approval
Approval ≠ PO
PO ≠ shipment
Shipment/incoming ≠ Receipt
Receipt ≠ Available Stock
Receipt ≠ final cost
PO/Receipt ≠ AP
AP ≠ Payment
```

---

# 9. Material Risk / Scenario Register

| Risk ID | Concern | Current status | Business impact | Architecture impact | Classification | Owner / next action |
|---|---|---|---|---|---|---|
| `RISK-PUR-01` | Branch planning scope lost after Cart | MITIGATED LOCALLY | Duplicate/opaque need | Provenance loss | DESIGN NOW | Closed via `17/25/36` |
| `RISK-PUR-02` | Estimasi Stok mistaken for available/physical stock | MITIGATED LOCALLY | False availability | Cross-domain truth corruption | DESIGN NOW | Preserve labels/boundary |
| `RISK-PUR-03` | Same need planned twice across scopes | MITIGATED PARTIALLY | Over-purchase | Need lineage/concurrency | DESIGN NOW + TECH EXT | Branch provenance + incoming; concurrency external |
| `RISK-PUR-04` | Auto Min Stock opaque/unstable | MITIGATED LOCALLY | Wrong recommendation | Formula inconsistency | DESIGN NOW | Closed by `18/19/23/24/35` |
| `RISK-PUR-05` | Two buyers act concurrently on same need | EXTERNAL DEPENDENCY | Duplicate order | Concurrency/idempotency | PREPARE FOR EXTENSION | Architecture + Purchasing owner |
| `RISK-PUR-06` | Stock elsewhere may make transfer preferable to buy | EXTERNAL DEPENDENCY | Unnecessary purchase | Transfer/stock-scope coupling | PREPARE FOR EXTENSION | Transfer + Inventory owner |
| `RISK-PUR-07` | Supplier MOQ/pack/UoM changes commercial order Qty | BOUNDARY DEFINED | Wrong PO qty | Unit conversion/source pricing | PREPARE FOR EXTENSION | Product + Purchasing owner |
| `RISK-PUR-08` | Ordered mistaken for received | MITIGATED LOCALLY | False stock confidence | Lifecycle collapse | DESIGN NOW | `38` + explicit labels |
| `RISK-PUR-09` | Partial/short/over/damaged/wrong receipt | EXTERNAL DEPENDENCY | Incorrect incoming/stock | Receiving truth | DEFER SAFELY locally | Receiving owner |
| `RISK-PUR-10` | Estimated purchase price treated as exact | MITIGATED LOCALLY | Budget error | Price provenance | DESIGN NOW | `42` |
| `RISK-PUR-11` | Budget simulation becomes unauthorized hard block | MITIGATED LOCALLY | Valid purchase blocked | Finance/approval coupling | DESIGN NOW boundary | Advisory only; Finance owner later |
| `RISK-PUR-12` | Stale stock/price recommendation committed silently | MITIGATED LOCALLY | Wrong qty/spend | Freshness/current-state | DESIGN NOW | `21/30/42` |
| `RISK-PUR-13` | Supplier grouping starts too early | MITIGATED LOCALLY | Workflow friction | Planning-sourcing coupling | DESIGN NOW boundary | `33/41` |
| `RISK-PUR-14` | Cross-legal-entity purchase/stock facts mixed | EXTERNAL DEPENDENCY | Legal/accounting error | Entity boundary | PREPARE FOR EXTENSION | Legal Entity + Purchasing + Inventory + Finance |
| `RISK-PUR-15` | Autonomous forecasting/ordering introduced before governance | DO NOT BUILD YET | Unreviewed commitments | High automation risk | DO NOT BUILD YET | New explicit owner decision required |

---

# 10. Benchmark Evidence — Non-Normative

Benchmark was used only to test maturity and edge cases. It does not override Coreneus local decisions.

## 10.1 Odoo 18 — Replenishment / Forecast

Official documentation reviewed 2026-10-30:

- https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/inventory/warehouses_storage/replenishment/reordering_rules.html
- https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/inventory/warehouses_storage/reporting/forecast.html

Observed pattern:

- separates On Hand, Incoming, Outgoing and Forecasted quantities;
- replenishment can use forecasted stock and lead-time concepts;
- manual replenishment allows review before ordering;
- supplier/package-related ordering multiples are separate concerns from raw need logic.

**Coreneus classification:** `ADAPT`.

Coreneus intentionally keeps user-reviewed planning → Cart and does not use benchmark automation as implicit approval for automatic PO creation.

## 10.2 ERPNext — Material Request / Purchase Order

Official documentation reviewed 2026-10-30:

- https://docs.frappe.io/erpnext/material-request
- https://docs.frappe.io/erpnext/purchase-order

Observed pattern:

- internal requirement is distinct from supplier commitment;
- requested quantity does not itself increase stock;
- projected quantity includes expected incoming/outgoing concepts;
- Ordered and Received are separate states;
- partial ordered/received quantities remain traceable;
- source references help prevent unrelated duplicate downstream ordering.

**Coreneus classification:** `ADAPT`.

The exact ERPNext lifecycle/status model is not copied into Coreneus.

## 10.3 Microsoft Dynamics 365 Supply Chain — Planned Order Firming

Official documentation reviewed 2026-10-30:

- https://learn.microsoft.com/en-us/dynamics365/supply-chain/master-planning/planning-optimization/planned-order-firming

Observed pattern:

- planned orders remain planning objects until they are firmed/released into actual purchase/transfer/production orders.

**Coreneus classification:** `ADAPT`.

Supports the local boundary that recommendation/planning is not the same as commitment.

## 10.4 Microsoft Dynamics 365 Business Central — Purchase Price

Official documentation reviewed 2026-10-30:

- https://learn.microsoft.com/en-us/dynamics365/business-central/purchasing-how-record-purchase-price-discount-payment-agreements

Observed pattern:

- purchase price depends on vendor, item, quantity, UoM, date and other commercial context;
- when no applicable special purchase price exists, last direct cost can be used as a fallback.

**Coreneus classification:** `ADAPT`.

This supports using last purchase/direct cost only as a **fallback estimate**, not as guaranteed current supplier price.

---

# 11. Dependency / Owner Contract Register

| Dependency | Owner | Minimum fact/decision needed | Affected area | Blocker? |
|---|---|---|---|---|
| Authoritative physical/on-hand and stock-place truth | Inventory | current stock by applicable Stock Place/scope | stock condition, Auto Qty | Required source; local design can proceed |
| Branch ↔ Stock Place service mapping | Organization + Inventory | which stock places serve planning scope | multi-branch calculation | Required before implementation |
| Movement classification | owning Product/Inventory policy | current governed classification | ranking/filter | Not local blocker for UI |
| Outstanding confirmed incoming | Purchasing/Receiving | remaining confirmed Qty not received/cancelled | anti-double-order | Required before implementation |
| Transfer-vs-Buy | Transfer + Inventory | when stock elsewhere can satisfy need | future recommendation | Non-blocker now |
| Product identity/UoM | Product + Inventory | SKU identity, base UoM, valid conversion | downstream ordering/receipt | Required downstream |
| Supplier eligibility/pricing | Purchasing/Supplier | supplier catalog, current price validity, terms | sourcing/estimate | Non-blocker for planning |
| Supplier MOQ/pack | Product/Purchasing | governed commercial conversion | order Qty | Downstream |
| Budget authority | Finance + source workflow | comparable budget basis, commitments, warn/stop/override policy | budget control | Advisory only now |
| Permissions/SoD | Access | who may plan, purchase, approve, receive | actions | Required before implementation |
| Legal entity | Legal/Organization | owning entity and cross-entity rules | supplier/stock/finance | Required when applicable |
| Concurrency/idempotency | Architecture | safe current-state/retry/conflict contract | duplicate prevention | Required before production |
| Tax/AP/payment | Finance/Tax | authoritative accounting/tax/payment policy | downstream finance | Outside local scope |

---

# 12. Minimum Purchasing/Receiving → Inventory/Costing Evidence Contract

This section is a **cross-domain evidence requirement / owner gap**, not a Receiving workflow specification.

Inventory/Costing eventually needs authoritative evidence for:

1. exact Product/SKU identity actually received;
2. actual received quantity, not merely ordered quantity;
3. base/receiving UoM and valid conversion context;
4. actual Stock Place/location of physical receipt;
5. actual receipt event/time and procurement lineage;
6. partial / short / over / damaged / wrong-item disposition;
7. whether remaining supplier incoming is still open, cancelled, rejected, returned or otherwise unresolved;
8. cost-evidence status: final, supported provisional, or UNKNOWN;
9. supplier invoice / late charge / correction lineage when available;
10. return/disposition evidence;
11. verified legal-entity context when relevant.

Purchase Planning only consumes the subset needed for planning, especially:

```text
remaining/outstanding confirmed incoming by relevant SKU/scope
```

It must not infer physical receipt from PO status.

---

# 13. Finance Boundary

The local planning document must not create:

- debit/credit;
- GL accounts;
- AP recognition;
- tax treatment;
- payment timing;
- final inventory valuation;
- freight/charge allocation;
- period-close behavior.

Finance owner principles to preserve:

```text
PO or physical receipt alone ≠ automatically vendor AP
movement time ≠ cost availability ≠ Finance posting
UNKNOWN cost ≠ zero
financial refund/correction ≠ physical return
```

Estimated Purchase Price / Estimated Spend exists for planning and budget simulation only until downstream owner evidence becomes authoritative.

---

# 14. Foundation / UX Audit

## 14.1 Applied filter transparency — PASS

`LC-PUR-PLN-37` aligns with the global prohibition against hidden material filters.

Applied/context filters must remain recognizable/discoverable.

## 14.2 Suggestion vs authority — PASS

Auto Qty, supplier suggestion, priority and estimated price remain explicitly derived/suggested until the owning workflow confirms consequential actions.

## 14.3 Stale/current state — PASS WITH IMPLEMENTATION DEPENDENCY

`LC-PUR-PLN-21` and `30` require meaningful stale/recalculation handling and revalidation before consequential Add-to-Cart action.

Exact freshness thresholds remain an implementation/owner concern.

## 14.4 Concurrency — OPEN EXTERNAL DEPENDENCY

The UI/business requirement forbids silent destructive overwrite and duplicate intent, but exact locking/versioning/idempotency remains Architecture-owned.

## 14.5 Color-only meaning — PASS

Status colors require text/state reinforcement.

## 14.6 Table / data interaction — PASS AT DESIGN LEVEL

Product Group and SKU comparison are valid table/list-tabular use cases.

Expected mechanics should follow Foundation Vol03:

- clear sortable state;
- applied filter summary near the data view;
- horizontal overflow owned by the data region;
- normal page-level vertical flow;
- no automatic “all mobile tables become cards” rule;
- no spreadsheet-everywhere editing.

---

# 15. Open Questions / External Dependencies

## 15.1 Local Purchase Planning

```text
No pending LC-PUR-PLN decision at this handoff cut.
```

A new local question should only be opened if:

- new business evidence appears;
- a real conflict is found during cross-chat reconciliation;
- a downstream owner contract forces a refinement;
- or the user explicitly changes a requirement.

## 15.2 External owner gaps

Still open outside this local owner:

- complete Purchase Requisition / RFQ / PO lifecycle;
- approval and authorization policy;
- supplier sourcing/scoring and preferred-supplier rules;
- exact outstanding-incoming calculation source;
- Receiving states and controls;
- partial receipt / over / short / damaged / wrong-item handling;
- supplier returns;
- Transfer-vs-Buy;
- purchase UoM/MOQ/pack conversion;
- hard/soft budget enforcement;
- Finance/AP/Tax/Payment;
- legal-entity/intercompany treatment;
- technical concurrency, retry, idempotency, APIs and data model.

---

# 16. Maturity / QA

## 16.1 Local maturity

| Area | Result |
|---|---|
| Business meaning | **HIGH / LOCALLY MATURE** |
| Planning Group page | **DESIGN-READY** |
| SKU detail | **DESIGN-READY** |
| Auto Min Stock / Auto Qty semantics | **LOCALLY MATURE** |
| Multi-branch provenance | **LOCALLY MATURE** |
| Anti-double-order semantics | **LOCALLY MATURE; authoritative incoming source is external** |
| Priority model | **LOCALLY MATURE** |
| Estimated spend / budget simulation | **LOCALLY MATURE at advisory level** |
| Supplier grouping boundary | **DEFINED; downstream sourcing workflow not finalized** |
| Receiving | **EXTERNAL OWNER GAP** |
| Implementation | **NOT READY** |
| Canonical Purchasing domain | **NOT FINAL** |

## 16.2 QA result

**PASS for local reconciliation/handoff.**

No material local blocker was found that justifies creating another decision batch before cross-chat reconciliation.

## 16.3 Safe next actions

### DESIGN NOW
- Group planning page;
- SKU detail;
- visible applied filters;
- priority/status representation;
- Cart provenance UX;
- stale/recalculate UX;
- estimated price provenance;
- advisory budget summary.

### PREPARE FOR EXTENSION
- authoritative incoming integration;
- Transfer-vs-Buy;
- supplier grouping/sourcing;
- commercial UoM/MOQ;
- legal entity;
- concurrency/idempotency;
- permission/SoD.

### DEFER SAFELY
- detailed Receiving workflow;
- supplier return;
- full RFQ/quotation comparison;
- advanced budget enforcement;
- cost-charge finalization mechanics.

### DO NOT BUILD YET
- autonomous ordering;
- opaque AI reorder score;
- supplier auto-commitment;
- automatic hard budget cuts;
- invented AP/journal/tax behavior.

---

# 17. Handoff to Future Purchasing / Receiving Consolidation

Future Purchasing/Receiving consolidation should consume this document as a local source and reconcile, not overwrite, the following established Purchase Planning facts:

1. Planning ends at Cart locally.
2. Branch scope and branch contribution must remain traceable.
3. Planning recommendation is editable and not authoritative commitment.
4. Outstanding confirmed incoming must reduce duplicate need.
5. Physical stockout remains visible even if incoming covers the need.
6. Supplier is optional during planning.
7. Supplier grouping belongs after Cart in downstream sourcing/review.
8. Planning stock need must not be silently rewritten by supplier pack/MOQ.
9. Estimated purchase price requires provenance.
10. Budget prioritization is advisory until Finance/source workflow adopts a stronger control.
11. Ordered, received, available, cost-final, AP and payment facts must remain distinct.

Any downstream lifecycle design that cannot preserve these semantics must raise:

```text
CROSS-CHAT RECONCILIATION REQUIRED
```

rather than silently redefining the local decisions.

---

# 18. Handoff to Master Inventory & Costing

This local workstream contributes the following evidence to Inventory/Costing recovery:

- Planning distinguishes physical/on-hand from projected planning stock.
- Cart does not automatically reserve stock.
- Branch planning may use multiple/shared Stock Places but requires owner mapping.
- Purchase Planning maintains branch-level need provenance.
- Outstanding confirmed incoming reduces new purchase need but is not on-hand.
- PO/incoming is not physical receipt.
- Planning need is expressed in stock/base-unit terms before supplier-commercial rounding.
- Receiving must eventually provide actual received SKU, Qty, UoM context, Stock Place, receipt time, discrepancy/disposition and cost-evidence state.
- Cost may be final, supported provisional or UNKNOWN according to Inventory/Finance owner rules; Purchase Planning must not turn UNKNOWN into zero.

Inventory/Costing should use this as **Purchasing Planning evidence**, not as proof that Receiving or Procurement lifecycle has been finalized.

---

# 19. Continuity Record

```text
Local decision namespace     : LC-PUR-PLN
Effective range              : 01–42
Local open decision count    : 0
Cross-domain dependencies    : remain open
Local scope                  : Purchase Planning → Cart
Handoff status               : READY FOR CROSS-CHAT RECONCILIATION
Canonical status             : NON-CANONICAL
Implementation status        : NOT IMPLEMENTATION READY
```

**END — LOCAL LEGACY RECONCILIATION / HANDOFF v0.1.1**
