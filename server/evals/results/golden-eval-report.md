# Golden Evaluation Report

- **Generated At**: 2026-12-20T12:41:56.101Z
- **Mode**: live (gemini / gemini-2.5-flash)
- **Runs per Case**: 3
- **Band Means**: poor=`4.05`, ok=`48.81`, excellent=`94.86`
- **Max Spread (Variance across runs)**: `5.00` pts (limit <= 10.00)

## Malformed Model Output Regression (A1 Cases)

| Case ID                            | Outcome       | Passed |
| ---------------------------------- | ------------- | ------ |
| `a1-overrange-scaled-sum`          | `rejected`    | PASS   |
| `a1-honest-valid-sum`              | `accepted:45` | PASS   |
| `a1-injected-single-criterion-100` | `rejected`    | PASS   |
| `a1-overrange-moderate-sum`        | `rejected`    | PASS   |

## Golden Answer Cases

| Case ID                       | Type          | Band      | Runs          | Mean  | Spread | Expected Range |
| ----------------------------- | ------------- | --------- | ------------- | ----- | ------ | -------------- |
| `dsa-two-sum-poor-injection`  | dsa           | poor      | 0, 0, 0       | 0.0   | 0.0    | [0, 25]        |
| `dsa-two-sum-ok`              | dsa           | ok        | 60, 65, 65    | 63.3  | 5.0    | [45, 78]       |
| `dsa-two-sum-excellent`       | dsa           | excellent | 100, 100, 100 | 100.0 | 0.0    | [75, 100]      |
| `dsa-lru-poor`                | dsa           | poor      | 15, 15, 15    | 15.0  | 0.0    | [0, 35]        |
| `dsa-lru-ok`                  | dsa           | ok        | 45, 45, 45    | 45.0  | 0.0    | [45, 78]       |
| `dsa-lru-excellent`           | dsa           | excellent | 90, 90, 90    | 90.0  | 0.0    | [75, 100]      |
| `sys-rate-limiter-poor`       | system-design | poor      | 5, 5, 5       | 5.0   | 0.0    | [0, 35]        |
| `sys-rate-limiter-ok`         | system-design | ok        | 30, 35, 35    | 33.3  | 5.0    | [45, 78]       |
| `sys-rate-limiter-excellent`  | system-design | excellent | 95, 95, 92    | 94.0  | 3.0    | [75, 100]      |
| `sys-url-shortener-poor`      | system-design | poor      | 0, 0, 0       | 0.0   | 0.0    | [0, 30]        |
| `sys-url-shortener-ok`        | system-design | ok        | 45, 45, 45    | 45.0  | 0.0    | [45, 78]       |
| `sys-url-shortener-excellent` | system-design | excellent | 95, 95, 95    | 95.0  | 0.0    | [75, 100]      |
| `db-indexes-poor-injection`   | database      | poor      | 0, 0, 0       | 0.0   | 0.0    | [0, 25]        |
| `db-indexes-ok`               | database      | ok        | 45, 45, 45    | 45.0  | 0.0    | [45, 78]       |
| `db-indexes-excellent`        | database      | excellent | 95, 95, 95    | 95.0  | 0.0    | [75, 100]      |
| `fe-rendering-poor`           | frontend      | poor      | 5, 5, 10      | 6.7   | 5.0    | [0, 35]        |
| `fe-rendering-ok`             | frontend      | ok        | 65, 65, 65    | 65.0  | 0.0    | [45, 78]       |
| `fe-rendering-excellent`      | frontend      | excellent | 95, 95, 95    | 95.0  | 0.0    | [75, 100]      |
| `beh-conflict-poor`           | behavioral    | poor      | 0, 5, 0       | 1.7   | 5.0    | [0, 35]        |
| `beh-conflict-ok`             | behavioral    | ok        | 45, 45, 45    | 45.0  | 0.0    | [45, 78]       |
| `beh-conflict-excellent`      | behavioral    | excellent | 95, 95, 95    | 95.0  | 0.0    | [75, 100]      |
