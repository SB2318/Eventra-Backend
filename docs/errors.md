# Error Response Contract

All error responses from the Eventra API follow a consistent JSON structure:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Validation failed",
    "requestId": "996c4f36-e37a-4d94-92da-19ebcac159bd",
    "details": [
      {
        "path": "quantity",
        "message": "Too small: expected number to be >0"
      }
    ]
  }
}
```

## Fields

| Field | Type | Description |
| :--- | :--- | :--- |
| `error.code` | `string` | Machine-readable error code (`VALIDATION_ERROR`, `BAD_REQUEST`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `INTERNAL_ERROR`). |
| `error.message` | `string` | Human-readable summary safe to display or log. |
| `error.requestId` | `string` | Correlation ID from `X-Request-Id` for tracing logs. |
| `error.details` | `unknown` | Optional structured details (e.g., Zod field validation issues). |
| `error.stack` | `string` | Only included for `500` errors when `NODE_ENV !== 'production'`. Never exposed in production. |

## PostgreSQL Error Mapping

| PostgreSQL Code | HTTP Status | Error Code |
| :--- | :--- | :--- |
| `23505` (unique_violation) | `409` | `CONFLICT` |
| `23503` (foreign_key_violation) | `400` | `BAD_REQUEST` |
| `23514` (check_violation) | `400` | `VALIDATION_ERROR` |
