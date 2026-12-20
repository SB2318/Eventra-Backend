import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter } from 'k6/metrics';

const bookingSuccess = new Counter('booking_success');
const bookingSoldOut = new Counter('booking_sold_out');
const bookingRateLimited = new Counter('booking_rate_limited');
const bookingServerErrors = new Counter('booking_server_errors');

export const options = {
  scenarios: {
    single_event_booking: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '15s', target: 10 },
        { duration: '30s', target: 50 },
        { duration: '15s', target: 100 },
        { duration: '10s', target: 0 },
      ],
      exec: 'bookSingleEvent',
    },
    event_listing: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '15s', target: 10 },
        { duration: '30s', target: 50 },
        { duration: '15s', target: 100 },
        { duration: '10s', target: 0 },
      ],
      exec: 'listEvents',
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<500', 'p(99)<1000'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://127.0.0.1:3000';
const EVENT_ID = __ENV.EVENT_ID || '';
const CUSTOMER_TOKEN = __ENV.CUSTOMER_TOKEN || '';

export function bookSingleEvent() {
  const res = http.post(
    `${BASE_URL}/api/v1/events/${EVENT_ID}/bookings`,
    JSON.stringify({ quantity: 1 }),
    {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${CUSTOMER_TOKEN}`,
        'Idempotency-Key': `k6-${__VU}-${__ITER}`,
      },
    }
  );

  if (res.status === 201) bookingSuccess.add(1);
  else if (res.status === 409) bookingSoldOut.add(1);
  else if (res.status === 429) bookingRateLimited.add(1);
  else if (res.status >= 500) bookingServerErrors.add(1);

  check(res, {
    'booking status is 201, 409, or 429': (r) => [201, 409, 429].includes(r.status),
  });
  sleep(0.1);
}

export function listEvents() {
  const res = http.get(`${BASE_URL}/api/v1/events?page=1&limit=20`);
  check(res, {
    'list events status is 200': (r) => r.status === 200,
  });
  sleep(0.1);
}
