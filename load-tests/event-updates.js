import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  scenarios: {
    organizer_event_updates: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '15s', target: 5 },
        { duration: '30s', target: 20 },
        { duration: '15s', target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<500'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://127.0.0.1:3000';
const EVENT_ID = __ENV.EVENT_ID || '';
const ORGANIZER_TOKEN = __ENV.ORGANIZER_TOKEN || '';

export default function () {
  const res = http.patch(
    `${BASE_URL}/api/v1/events/${EVENT_ID}`,
    JSON.stringify({
      title: `Load Test Event Update ${__VU}-${__ITER}`,
    }),
    {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ORGANIZER_TOKEN}`,
      },
    }
  );

  check(res, {
    'update status is 200 or 429': (r) => [200, 429].includes(r.status),
  });
  sleep(0.2);
}
