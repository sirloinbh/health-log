# Period brush on the lab trend chart (#437)

Design-system 1.8.0 (synced in #490) lets `BrushChart` draw a line (`variant="line"`) and leave out the summed total (`showTotal={false}`). The trend card now shows that brush above the line chart for any test with two or more results. Drag across points, click one (Shift+click extends), or use Shift+arrow keys; Escape or "Clear" ends the brush. The status line reads "2024-03-01 to 2025-03-01: 2 points", with no total.

The brushed period narrows the line chart (with its reference band, out-of-range markers and unit note) and the results table. The brush itself always shows every result, so the period can be changed or cleared. Choosing another test starts with no brush.

| File                                   | Change                                                          |
| -------------------------------------- | --------------------------------------------------------------- |
| `frontend/src/lab-trend-card.tsx`      | `BrushChart` over `TrendView`; chart and table follow the range |
| `frontend/src/lab-trend-card.test.tsx` | A test: brush narrows the table, Clear restores it              |

Closes #437. The browser check at 390×844 and 1440×900 on the running stack stays a user-todo.
