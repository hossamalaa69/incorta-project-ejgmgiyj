# CafeInsight practice dataset

A fictional coffee-shop chain in Saudi Arabia. Every name, ID, phone number and amount is made up.
The data covers **1 Jan 2024 – 28 Nov 2026**: full years 2024 and 2025, and 2026 up to 28 Nov (35 months, 28 branches in 5 regions). November 2026 is a partial month. Generated with random seed 42.

## Files

| Data source | Table | Rows | Key | Joins to (parent) |
|---|---|---|---|---|
| master_crm | regions | 5 | region_code | — |
| master_crm | branches | 28 | branch_id | regions (region_code) |
| master_crm | product_categories | 6 | category_id | — |
| master_crm | products | 40 | product_id | product_categories (category_id) |
| master_crm | customers | 32,000 | customer_id | home_branch alias (home_branch_id → branch_id) |
| master_crm | employees | 414 | employee_id | home_branch alias (home_branch_id → branch_id) |
| master_crm | suppliers | 8 | supplier_id | — |
| master_crm | user_region_access | 15 | username + region_code | — (security only) |
| operations_pos | orders | 1,630,268 | order_id | branches, customers, employees |
| operations_pos | order_items | 2,691,441 (incl. 300 duplicates) | order_id + line_no | orders, products, promotions |
| operations_pos | payments | 1,630,268 | payment_id | orders |
| operations_pos | promotions | 18 | promo_id | — |
| operations_pos | inventory_daily | 488,155 | branch_id + product_id + stock_date | branches, products |
| operations_pos | waste_log | 134,645 | waste_id | branches, products |
| operations_pos | purchase_orders | 62,676 | po_id | suppliers, branches, products |
| operations_pos | staff_shifts | 297,456 | shift_id | employees, branches |

Notes:
- Every fact table has a `region_code` column for the row-level security filter, and a `last_updated` column for incremental loads.
- `customers.home_branch_id` and `employees.home_branch_id` are a **different role** from the branch of an order or shift. Join them to an alias of branches (e.g. `home_branch`), not to `branches` itself.
- `order_items.promo_id` is empty when no promotion applied.
- `orders.customer_id` is empty for anonymous (non-loyalty) orders; about 45% of orders have a customer.
- Timestamps are `yyyy-MM-dd HH:mm:ss`; dates are `yyyy-MM-dd`. Amounts are in SAR.

## Column highlights

- **orders**: order_ts, order_date, channel (In-store, App Pickup, Delivery, Drive-Thru), employee_id (cashier), items_count, gross / discount / net amount
- **order_items**: quantity, unit_price_sar, gross_amount_sar, discount_sar, net_amount_sar, promo_id
- **products**: price_sar, unit_cost_sar (margin = price − cost), is_stocked (1 = bakery, desserts, retail: tracked in inventory), is_seasonal, launch_date
- **customers**: gender, birth_year, join_date, loyalty_tier (Silver / Gold / Platinum), marketing_opt_in, status
- **employees**: role (Branch Manager, Shift Supervisor, Barista), hire_date, hourly_cost_sar, employment_type
- **inventory_daily**: opening, received, sold, wasted and closing quantity; stock_out_flag (demand was higher than planned stock)
- **waste_log**: reason (Unsold end of day, Expired, Spilled, Wrong order), cost_sar
- **purchase_orders**: expected vs delivered date, delivery_status (On time, Late, Pending)
- **staff_shifts**: shift_type (Morning, Evening, Night), start_ts, end_ts, hours

## Built-in data quality issues (for discussion)

| ID | Issue | Where you'll see it |
|---|---|---|
| DQ-01 | 300 duplicated rows in order_items | Load log: Loaded > Total Rows for order_items |
| DQ-02 | 40 customers with empty home_branch_id and region_code | Missing from home-branch reports; hidden by the security filter |
| DQ-03 | 25 night shifts with end_ts before start_ts (negative hours) | Sum of hours / sales per labour hour |

## Patterns to find in dashboards

- **Growth**: SAR 16.0M in 2024, SAR 18.8M in 2025, SAR 18.9M in 2026 up to 28 Nov (~10% a year); October 2026 is the best month.
- **Seasonality**: Ramadan (Mar–Apr 2024, Mar 2025, Feb–Mar 2026) moves traffic to evenings and after midnight; Saffron Latte sells only in Ramadan. Cold drinks peak May–Sep, hot drinks Dec–Feb. National Day (23 Sep), Founding Day (22 Feb) and Eid spike sales.
- **Peak hours**: 7–10 am and 7–11 pm; office branches are morning-heavy and close early, malls are evening-heavy.
- **Declining branch**: *Jeddah - Corniche* falls steadily from May 2026 (a competitor opened nearby), down ~40% by Oct 2026.
- **New branch**: *Riyadh - Al Yasmin* opens 1 Sep 2025 and ramps up over ~5 months. Several branches open during 2024 (Jazan, Diriyah, Najran, Al Ula).
- **Tourism**: southern branches rise in summer; *Al Ula - Old Town* peaks Dec–Feb; the airport peaks in summer and December.
- **Waste**: *Al Khobar - Corniche* and *Abha - Al Muftaha* waste the most (≈4% of sales vs ≈2.8% median) because they over-order bakery.
- **Staffing**: *Riyadh - King Fahd Road* (office branch) is overstaffed in the evening, so its sales per labour hour are low.
- **Suppliers**: *Riyadh Fresh Bakes* and *Arabian Bean Traders* deliver late most often.
- **Products**: Iced Spanish Latte and Spanish Latte are the best sellers; Pistachio Iced Latte and Pistachio Kunafa launch 1 Jun 2025.
- **Loyalty**: ~30% of loyalty customers churn at some point (good for RFM: Champions / At Risk / Lost); the top 10% of customers bring ~40% of loyalty sales. App, delivery and loyalty shares grow over time.
- **Promotions**: 18 campaigns across the three years; promotion days lift traffic ~12%.

## Suggested security users (edit to your sandbox users)

`rm.central`, `rm.western`, `rm.eastern`, `rm.southern`, `rm.northern` (one region each), `head.operations` and `head.marketing` (all five regions).
