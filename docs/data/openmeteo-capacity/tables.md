# Open-Meteo calculated planning tables

Owner-confirmed quota: 5 million weighted calls/month. Workloads, cache efficiency and capacity are assumptions, not measurements. Subscription price unknown.

| MAU | light monthly weighted calls | expected monthly weighted calls | heavy monthly weighted calls |
| --- | --- | --- | --- |
| 100 | 328.6 (0%) | 12,491.5 (0.2%) | 703,886.2 (14.1%) |
| 500 | 1,642.8 (0%) | 62,457.4 (1.2%) | 3,519,430.8 (70.4%) |
| 1,000 | 3,285.7 (0.1%) | 124,914.8 (2.5%) | 7,038,861.6 (140.8%) |
| 5,000 | 16,428.4 (0.3%) | 624,574.1 (12.5%) | 35,194,308 (703.9%) |
| 10,000 | 32,856.7 (0.7%) | 1,249,148.2 (25%) | 70,388,616 (1,407.8%) |
| 20,000 | 65,713.4 (1.3%) | 2,498,296.3 (50%) | 140,777,232 (2,815.5%) |
| 40,000 | 131,426.9 (2.6%) | 4,996,592.6 (99.9%) | 281,554,464 (5,631.1%) |
| 50,000 | 164,283.6 (3.3%) | 6,245,740.8 (124.9%) | 351,943,080 (7,038.9%) |
| 100,000 | 328,567.2 (6.6%) | 12,491,481.6 (249.8%) | 703,886,160 (14,077.7%) |

| 1,000 subscribers: conversion | MAU | Cloudflare offered demand USD | OM quota % | Within modeled limits |
| --- | --- | --- | --- | --- |
| 2% | 50,000 | 262.42 | 124.9 | No |
| 5% | 20,000 | 75.78 | 50 | No |
| 10% | 10,000 | 14.66 | 25 | No |
| 15% | 6,666.7 | 10.29 | 16.7 | Yes; untested |
