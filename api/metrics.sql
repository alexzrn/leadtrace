WITH relevant AS (
 SELECT id, visitor, created FROM submissions
 WHERE created >= $1 AND created < $2
 OR id IN (SELECT submission FROM payments WHERE created >= $1 AND created < $2)
), assigned AS (
 SELECT l.id, l.created, coalesce(t.source,'unknown') AS source, coalesce(t.campaign,'') AS campaign
 FROM relevant l LEFT JOIN LATERAL (
  SELECT source, campaign FROM visits v
  WHERE v.visitor=l.visitor AND v.created BETWEEN l.created-interval '720 hours' AND l.created
  ORDER BY
    CASE WHEN $3 THEN v.created END ASC,
    CASE WHEN NOT $3 THEN (v.source='direct') END ASC,
    v.created DESC, v.id
  LIMIT 1
 ) t ON true
), ledger(day,source,campaign,sessions,leads,sales,income,cost) AS (
 SELECT (created AT TIME ZONE 'Europe/Moscow')::date, source,campaign,1,0,0,0::bigint,0::bigint
 FROM visits WHERE created >= $1 AND created < $2
 UNION ALL
 SELECT (created AT TIME ZONE 'Europe/Moscow')::date,source,campaign,0,1,0,0,0
 FROM assigned WHERE created >= $1 AND created < $2
 UNION ALL
 SELECT (p.created AT TIME ZONE 'Europe/Moscow')::date,coalesce(a.source,'unknown'),coalesce(a.campaign,''),0,0,(p.kopecks>0)::int,p.kopecks,0
 FROM payments p LEFT JOIN assigned a ON a.id=p.submission WHERE p.created >= $1 AND p.created < $2
 UNION ALL
 SELECT day,'yandex',campaign,0,0,0,0,kopecks FROM spend
 WHERE day >= ($1::timestamptz AT TIME ZONE 'Europe/Moscow')::date AND day < ($2::timestamptz AT TIME ZONE 'Europe/Moscow')::date
 UNION ALL
 SELECT day,'vk',campaign,0,0,0,0,kopecks FROM vk_spend
 WHERE day >= ($1::timestamptz AT TIME ZONE 'Europe/Moscow')::date AND day < ($2::timestamptz AT TIME ZONE 'Europe/Moscow')::date
)
SELECT day::text,source,campaign,sum(sessions),sum(leads),sum(sales),sum(income),sum(cost)
FROM ledger GROUP BY day,source,campaign ORDER BY day,source,campaign
