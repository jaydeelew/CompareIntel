# Test Coverage Improvements

**Point-in-time note (December 2026).** This memo records edge-case tests added when the coverage goal was 70% for both apps. The files named below are still in the tree. The gates CI enforces now are different: backend `python -m coverage report --precision=6 --fail-under=69.99` on `app/` (`.github/workflows/ci.yml`), and frontend Vitest thresholds in `frontend/vite.config.ts` (statements 32, branches 24, functions 35, lines 32, set from a February 2026 baseline).

This document describes the edge case and error scenario tests added toward that earlier 70% goal.

## Backend Tests Added

### Authentication Edge Cases (`test_auth_edge_cases.py`)
- Token expiration and malformed tokens
- Password validation (empty, long, special characters)
- Password hashing edge cases
- Verification token handling
- Security checks (SQL injection, XSS attempts)

### Comparison Edge Cases (`test_comparison_edge_cases.py`)
- Input validation (empty, whitespace, long inputs)
- Model selection (no models, invalid IDs, too many)
- Tier validation and limit enforcement
- Rate limiting boundaries
- Error handling (API failures, partial failures)
- Streaming edge cases
- Anonymous user handling
- Conversation history validation

### Rate Limiting Edge Cases (`test_rate_limiting_edge_cases.py`)
- Boundary conditions (at/above/below limits)
- Reset scenarios (new day, same day)
- Usage increment edge cases
- Anonymous rate limits
- Extended tier limits
- Concurrent access scenarios

### Model Runner Edge Cases (`test_model_runner_edge_cases.py`)
- API error handling (timeouts, rate limits, auth errors)
- Invalid model handling
- Empty and long prompts
- Streaming error handling
- Response cleaning edge cases

## Frontend Tests Added

### useModelComparison Hook (`useModelComparison.edge-cases.test.ts`)
- Error handling and recovery
- Loading state transitions
- Input validation
- Response handling
- Abort controller edge cases

### Compare Service (`compareService.edge-cases.test.ts`)
- Network error handling
- API error responses (4xx, 5xx)
- Input validation
- Model selection validation
- Streaming error handling
- Concurrent request handling

## Running Tests

Backend:
```bash
cd backend
pytest --cov=app --cov-report=html
```

Frontend:
```bash
cd frontend
npm run test:coverage
```

## Coverage goals at the time of this memo

- Backend: about 70% on `app/` (CI now fails under 69.99 with `--precision=6`)
- Frontend: the 70% figure in this memo is the old target. The enforced thresholds are the numbers in `frontend/vite.config.ts` listed above
- Focus areas: Error handling, boundary conditions, invalid inputs
