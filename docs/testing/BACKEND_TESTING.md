# Backend Testing Guide

Comprehensive guide for testing the CompareIntel backend, covering setup, running tests, writing new tests, and best practices.

## Table of Contents

1. [Overview](#overview)
2. [Test Structure](#test-structure)
3. [Setup and Prerequisites](#setup-and-prerequisites)
4. [Running Tests](#running-tests)
5. [Test Configuration](#test-configuration)
6. [Writing Tests](#writing-tests)
7. [Test Fixtures](#test-fixtures)
8. [Test Factories](#test-factories)
9. [Testing Major Features](#testing-major-features)
10. [Best Practices](#best-practices)
11. [Troubleshooting](#troubleshooting)

## Overview

The backend test suite uses **pytest** with async support for FastAPI testing. Tests are organized into three categories:

- **Unit Tests**: Test individual functions and modules in isolation
- **Integration Tests**: Test API endpoints and database interactions
- **E2E Tests**: Test complete user workflows end-to-end

### Test Coverage Goals

- **Gate**: Coverage must reach **≥ 69.99%** measured by `coverage` on `app/` (exact 70.00% is not always attainable with integer statement counts; CI uses `--fail-under=69.99 --precision=6`).
- **Critical Paths**: Authentication, rate limiting, comparison endpoints, model runner, web search
- **Edge Cases**: Error handling, boundary conditions, invalid inputs, network failures

### Testing Framework Stack

Versions below are the minimums in `backend/requirements-dev.txt` (httpx is pinned in `backend/requirements.txt`):

- **pytest** >= 9.2.0 - Test runner
- **pytest-asyncio** >= 0.23.0 - Async test support
- **pytest-cov** >= 7.1.0 - Coverage reporting
- **pytest-mock** >= 3.14.0 - Mocking utilities
- **httpx** == 0.29.0 - HTTP client used by the FastAPI test client
- **pytest-timeout** >= 2.4.0 - Test timeout management
- **pytest-xdist** >= 3.8.0 - Optional parallel runs (`pytest -n auto`); listed in `requirements-dev.txt` under a local-only comment

## Test Structure

```
backend/tests/
├── conftest.py              # Shared fixtures and test configuration
├── factories.py             # Test data factories
├── unit/                    # pytest tests/unit/  (many test_*.py files)
├── integration/             # pytest tests/integration/
├── e2e/                     # pytest tests/e2e/test_workflows.py
├── probes/                  # Manual probes (leak, limits, race). CI does not run this directory
└── load/                    # locustfile.py. CI does not run this directory
```

Files the sections below name, all present:

- `tests/unit/test_auth.py`, `test_auth_edge_cases.py`
- `tests/unit/test_rate_limiting.py`, `test_rate_limiting_edge_cases.py`
- `tests/unit/test_model_runner.py`, `test_model_runner_edge_cases.py`
- `tests/unit/test_search_providers.py`, `tests/unit/test_utils.py`
- `tests/integration/test_api.py`, `test_comparison.py`, `test_comparison_edge_cases.py`, `test_comparison_attachments.py`, `test_admin.py`, `test_websearch.py`, `test_streaming.py`, `test_billing.py`
- `tests/e2e/test_workflows.py`

`tests/unit/` has many more modules than this list (spend cap, Stripe overage, CORS, verdicts, and others). List the directory when you need the full set.

## Setup and Prerequisites

### Install Dependencies

```bash
cd backend
pip install -r requirements-dev.txt
```

Required testing packages are in `requirements-dev.txt` (see versions in [Testing Framework Stack](#testing-framework-stack)). `httpx` is also pinned in `requirements.txt`. Parallel runs: `pytest -n auto -m unit` (`pytest-xdist` is already in `requirements-dev.txt`).

### Environment Setup

Tests automatically configure required environment variables in `conftest.py`:
- `SECRET_KEY`: Test secret key (automatically set)
- `OPENROUTER_API_KEY`: Test API key (automatically set)
- `ENVIRONMENT`: Set to `development` for tests
- Email service is mocked (no email configuration needed)

**No additional setup required** - tests work out of the box!

## Running Tests

### Basic Commands

```bash
# Run all tests
pytest

# Run with coverage report
pytest --cov=app --cov-report=html

# Run specific test category
pytest tests/unit/          # Unit tests only
pytest tests/integration/   # Integration tests only
pytest tests/e2e/           # E2E tests only

# Run specific test file
pytest tests/unit/test_auth.py

# Run specific test
pytest tests/unit/test_auth.py::TestUserRegistration::test_register_new_user

# Filter by marker (test modules declare unit | integration | e2e)
pytest -m unit
pytest -m integration
pytest -m e2e
pytest -m "not slow"
```

### Output Control

```bash
# Quiet mode (minimal output)
pytest -q

# Very quiet (no progress dots)
pytest -qq

# One-line traceback
pytest --tb=line

# Recommended quiet command
pytest -q --tb=line --disable-warnings
```

### Advanced Options

```bash
# Stop on first failure
pytest -x

# Stop after N failures
pytest --maxfail=3

# Run with markers
pytest -m unit              # Only unit tests
pytest -m integration       # Only integration tests
pytest -m e2e               # Only E2E tests
pytest -m "not slow"        # Skip slow tests

# Run in parallel (if pytest-xdist installed)
pytest -n auto
```

### Coverage Reports

```bash
# Generate HTML coverage report
pytest --cov=app --cov-report=html
# Open htmlcov/index.html in browser

# Generate multiple report formats
pytest --cov=app --cov-report=html --cov-report=xml --cov-report=term-missing
```

## CI/CD Integration

Backend tests run in GitHub Actions (`.github/workflows/ci.yml`), job `backend-test` (**Backend Tests**), working directory `backend/`.

That job runs, in order:

- `pytest tests/unit/ -v --cov=app --cov-report=xml --cov-report=term-missing`
- `python scripts/sync_help_me_choose_with_registry.py`
- `pytest tests/integration/ -v --cov=app --cov-report=xml --cov-report=term-missing --cov-append`
- `pytest tests/e2e/ -v --no-cov`
- Alembic upgrade, downgrade one step, upgrade again against the Postgres service
- `python -m coverage report --precision=6 --fail-under=69.99`
- HTML coverage under `htmlcov/` (uploaded as an artifact)
- Codecov upload (`codecov/codecov-action@v7`, flag `backend-coverage`)

Redis and Postgres service containers are defined on the job. `tests/probes/` and `tests/load/` are not part of these steps.

**When the job runs:**

- Push to `master` and pull requests to `master` start the workflow, except when `paths-ignore` matches the whole diff: `**.md`, `docs/**`, `.gitignore`. A docs-only change does not create a CI run.
- When the workflow starts, `backend-test` runs if the `backend` path filter matches (`backend/**`, `frontend/src/data/**`, `.github/workflows/ci.yml`, `.github/actions/**`) or the event is `workflow_dispatch`.
- `workflow_dispatch` runs the job even when the path filter is false.

**Skipping a run:**

GitHub skips workflows triggered by `push` and `pull_request` when the commit message contains one of: `[skip ci]`, `[ci skip]`, `[no ci]`, `[skip actions]`, `[actions skip]`. That check is the commit message. `workflow_dispatch` still runs.

**Coverage artifacts:**

- HTML report: workflow artifact from `htmlcov/`
- XML report: Codecov and the coverage artifact
- Terminal: the `coverage report` step in the job log

## Test Configuration

Configuration is in `backend/pyproject.toml` under `[tool.pytest.ini_options]`:

```toml
testpaths = ["tests"]
python_files = ["test_*.py", "*_test.py"]
python_classes = ["Test*"]
python_functions = ["test_*"]
addopts = "-v --strict-markers --tb=short --cov=app --cov-report=term-missing --cov-report=html --cov-report=xml"
asyncio_mode = "auto"
timeout = 300
```

**Key Settings:**
- Test paths: `tests/`
- Coverage: Enabled by default
- Async mode: Auto (handles async tests automatically)
- Timeout: 300 seconds per test
- Markers: `unit`, `integration`, `e2e`, `slow`

## Writing Tests

### Test File Structure

```python
"""
Test module description.
"""
import pytest
from fastapi.testclient import TestClient
from tests.factories import create_user, create_pro_user

# Mark test class with appropriate marker
@pytest.mark.unit
class TestMyFeature:
    """Test class description."""
    
    def test_basic_functionality(self, client, db_session):
        """Test basic functionality."""
        # Arrange
        user = create_user(db_session)
        
        # Act
        result = some_function(user)
        
        # Assert
        assert result == expected_value
    
    def test_edge_case(self, client, db_session):
        """Test edge case."""
        # Test implementation
        pass
```

### Unit Test Example

```python
import pytest
from app.utils import some_utility_function

@pytest.mark.unit
def test_utility_function():
    """Test utility function with various inputs."""
    # Arrange
    input_data = "test input"
    
    # Act
    result = some_utility_function(input_data)
    
    # Assert
    assert result is not None
    assert isinstance(result, str)
```

### Integration Test Example

```python
import pytest
from fastapi.testclient import TestClient

@pytest.mark.integration
def test_api_endpoint(authenticated_client):
    """Test API endpoint with authentication."""
    client, user, access_token, refresh_token = authenticated_client
    
    # Make authenticated request
    response = client.get(
        "/api/endpoint",
        headers={"Authorization": f"Bearer {access_token}"}
    )
    
    assert response.status_code == 200
    assert response.json()["status"] == "success"
```

### Testing Async Functions

```python
import pytest

@pytest.mark.asyncio
@pytest.mark.unit
async def test_async_function():
    """Test async function."""
    result = await some_async_function()
    assert result is not None
```

### Testing with Mocks

```python
from unittest.mock import patch, AsyncMock
import pytest

@pytest.mark.unit
@patch('app.external_service.api_call')
def test_with_mock(mock_api_call):
    """Test with mocked external service."""
    # Arrange
    mock_api_call.return_value = {"status": "success"}
    
    # Act
    result = function_that_calls_api()
    
    # Assert
    assert result["status"] == "success"
    mock_api_call.assert_called_once()
```

## Test Fixtures

Fixtures are defined in `conftest.py` and available to all tests.

### Database Fixtures

**`db_session`**: Fresh database session for each test
- In-memory SQLite database
- Creates all tables before test
- Drops all tables after test
- Complete isolation between tests

```python
def test_example(db_session):
    user = User(email="test@example.com")
    db_session.add(user)
    db_session.commit()
    assert user.id is not None
```

### API Client Fixtures

**`client`**: Test client with database dependency override
```python
def test_example(client):
    response = client.get("/api/endpoint")
    assert response.status_code == 200
```

**`authenticated_client`**: Test client with authenticated free tier user
- Returns: `(client, user, access_token, refresh_token)`

```python
def test_authenticated_endpoint(authenticated_client):
    client, user, access_token, refresh_token = authenticated_client
    response = client.get(
        "/api/protected",
        headers={"Authorization": f"Bearer {access_token}"}
    )
    assert response.status_code == 200
```

**Other authenticated client fixtures** (each returns `(client, user, access_token, refresh_token)`):
- `authenticated_client_starter`
- `authenticated_client_pro`
- `authenticated_client_admin`
- `authenticated_client_super_admin`

There is no `authenticated_client_starter_plus` or `authenticated_client_pro_plus`. Build those with `create_authenticated_client` in `conftest.py` and `create_starter_plus_user` / `create_pro_plus_user`.

### User Fixtures

Available user fixtures for different subscription tiers:

User fixtures in `conftest.py`:

- `test_user` and `test_user_free`
- `test_user_starter`, `test_user_starter_plus`, `test_user_pro`, `test_user_pro_plus`, `test_user_premium`
- `test_user_admin`, `test_user_super_admin`, `test_user_moderator`
- `test_user_unverified`, `test_user_inactive`

## Test Factories

Test factories are in `tests/factories.py` for creating test data.

### User Factories

```python
from tests.factories import (
    create_user,
    create_free_user,
    create_starter_user,
    create_pro_user,
    create_admin_user,
    create_unverified_user,
)

def test_example(db_session):
    # Create user with custom attributes
    user = create_user(
        db_session,
        email="custom@example.com",
        subscription_tier="pro"
    )
    
    # Or use tier-specific factories
    pro_user = create_pro_user(db_session)
    admin_user = create_admin_user(db_session)
```

### Other Factories

```python
from tests.factories import (
    create_conversation,
    create_conversation_message,
    create_usage_log,
    generate_compare_request,
    generate_model_response,
    create_app_settings,  # For web search configuration
)

def test_example(db_session):
    user = create_pro_user(db_session)
    conversation = create_conversation(db_session, user)
    message = create_conversation_message(db_session, conversation)
    
    # Generate mock request data
    request_data = generate_compare_request(
        models=["openai/gpt-4", "anthropic/claude-3.5-sonnet"]
    )
```

## Testing Major Features

### 1. Authentication Testing

**Location**: `tests/unit/test_auth.py`, `tests/unit/test_auth_edge_cases.py`

**Coverage**:
- User registration with email verification
- Login/logout flows
- Token refresh
- Password reset
- Email verification
- Token expiration and validation
- Password strength validation
- Edge cases (malformed tokens, expired tokens, etc.)

**Example**:
The live test is `TestUserRegistration.test_register_new_user` in `tests/unit/test_auth.py`. It posts `/api/auth/register` with `email` and `password` (reCAPTCHA is patched), expects HTTP 201, and reads the email from `response.json()["user"]["email"]`. The handler also returns `access_token`.

### 2. Model Comparison Testing

**Location**: `tests/integration/test_comparison.py`, `tests/integration/test_comparison_edge_cases.py`

**Coverage**:
- Streaming comparison requests
- Multiple model selection
- Token estimation
- Rate limiting enforcement
- Credit deduction
- Conversation history integration
- Error handling (API failures, timeouts)
- Edge cases (empty input, invalid models, etc.)

**Example**:
```python
@pytest.mark.integration
def test_comparison_streaming(authenticated_client):
    """Test streaming comparison endpoint."""
    client, user, token, _ = authenticated_client
    
    response = client.post(
        "/api/compare-stream",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "input_data": "What is AI?",
            "models": ["openai/gpt-4", "anthropic/claude-3.5-sonnet"]
        },
        stream=True
    )
    assert response.status_code == 200
```

### 3. Web Search Testing

**Location**: `tests/unit/test_search_providers.py`, `tests/integration/test_websearch.py`

**Coverage**:
- Search provider initialization
- Search query execution
- Search result formatting
- Provider availability checking
- Search provider factory
- Web search integration with model comparison
- Tool calling for web search-enabled models
- Error handling (API failures, rate limits)
- URL fetching functionality

**Example**:
```python
@pytest.mark.unit
async def test_search_provider_search():
    """Test search provider search functionality."""
    from app.search.brave import BraveSearchProvider
    from unittest.mock import AsyncMock, patch
    
    provider = BraveSearchProvider("test_api_key")
    
    with patch('httpx.AsyncClient.get') as mock_get:
        mock_get.return_value = AsyncMock(
            status_code=200,
            json=AsyncMock(return_value={
                "web": {
                    "results": [
                        {
                            "title": "Test Result",
                            "url": "https://example.com",
                            "description": "Test description"
                        }
                    ]
                }
            })
        )
        
        results = await provider.search("test query")
        assert len(results) > 0
        assert results[0].title == "Test Result"
```

### 4. Rate Limiting Testing

**Location**: `tests/unit/test_rate_limiting.py`, `tests/unit/test_rate_limiting_edge_cases.py`

**Coverage**:
- Per-user rate limiting
- Anonymous rate limiting
- Tier-based limits
- Credit-based rate limiting
- Usage tracking
- Reset mechanisms
- Boundary conditions
- Concurrent access

**Example**:
Credit helpers in `backend/app/rate_limiting.py` and `backend/app/credit_manager.py`:

- `check_user_credits(user, required_credits, db) -> tuple[bool, int, int]`
- `deduct_user_credits(user, ...)`
- `get_user_credits(user_id, db) -> int`

Free-tier daily credits are `DAILY_CREDIT_LIMITS["free"]` (100) in `backend/app/config/constants.py`. The model cap for that tier is 3 (`SUBSCRIPTION_CONFIG`), which is separate from the credit pool. See `tests/unit/test_rate_limiting.py`.

### 5. Credit System Testing

**Location**: `tests/integration/test_api.py`

**Coverage**:
- Credit allocation (daily/monthly)
- Credit deduction
- Credit balance queries
- Credit reset mechanisms
- Overage handling
- Tier-based credit limits

**Example**:
```python
@pytest.mark.integration
def test_credit_deduction(authenticated_client, db_session):
    """Test credit deduction on comparison."""
    client, user, token, _ = authenticated_client
    
    initial_credits = get_user_credits(user.id, db_session)
    
    # Make comparison request
    response = client.post(
        "/api/compare-stream",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "input_data": "Test",
            "models": ["openai/gpt-4"]
        }
    )
    
    # Verify credits were deducted
    final_credits = get_user_credits(user.id, db_session)
    assert final_credits < initial_credits
```

### 6. Attachments and vision inputs (compare payload)

**Location**: `tests/integration/test_comparison_attachments.py`

Compare requests are JSON. `CompareRequest` in `backend/app/routers/api/core.py` takes `attached_images` as a list of `{mime_type, base64_data, filename, placeholder}`. There is no multipart upload route for that payload.

The integration module covers a missing `mime_type` (HTTP 422) and an empty `attached_images` list. Vision message building is also covered by unit tests around `backend/app/llm/streaming.py`.

### 7. Conversation History Testing

**Location**: `tests/integration/test_api.py`

**Coverage**:
- Creating conversations
- Retrieving conversation list
- Retrieving conversation details
- Deleting conversations
- Conversation message storage
- Per-model conversation tracking

Routes in `backend/app/routers/api/conversations.py` (mounted at `/api` and `/api/v1`):

- `GET /conversations` and `GET /conversations/{conversation_id}`
- `PATCH /conversations/{conversation_id}`
- `DELETE /conversations/{conversation_id}` and `DELETE /conversations/all` (both HTTP 200)
- `POST /conversations/import` and `POST /conversations/breakout`

There is no `POST /conversations` that creates a row from a title. Comparisons persist conversation rows from the compare flow. Factories: `create_conversation` and `create_conversation_message` in `tests/factories.py`.

### 8. Admin Functionality Testing

**Location**: `tests/integration/test_admin.py`

**Coverage**:
- User management (list, update, delete)
- Role management
- Mock mode toggling
- App settings management
- Admin action logging
- Statistics endpoints

**Example**:
```python
@pytest.mark.integration
def test_admin_user_list(authenticated_client_admin):
    """Test admin user listing."""
    client, admin, token, _ = authenticated_client_admin
    
    response = client.get(
        "/api/admin/users",
        headers={"Authorization": f"Bearer {token}"}
    )
    
    assert response.status_code == 200
    assert "users" in response.json()
```

## Best Practices

### 1. Test Organization

- **One test file per module**: `test_auth.py` for `auth.py`
- **Group related tests**: Use test classes for related functionality
- **Descriptive names**: Test names should clearly describe what is tested
- **AAA Pattern**: Arrange, Act, Assert

### 2. Test Isolation

- Each test should be independent
- Use fixtures for setup/teardown
- Don't rely on test execution order
- Clean up after tests (fixtures handle this automatically)

### 3. Test Coverage

- Aim for roughly **≥ 70% effective** coverage (`coverage` `--fail-under=69.99` in CI reflects integer statement granularity)
- Focus on critical paths first
- Test edge cases and error scenarios
- Don't test implementation details

### 4. Assertions

- Use specific assertions: `assert result == expected` not `assert result`
- Test both success and failure cases
- Verify error messages when appropriate
- Check side effects (database changes, etc.)

### 5. Mocking

- Mock external services (APIs, email, etc.)
- Mock slow operations
- Don't mock what you're testing
- Use factories for test data

### 6. Performance

- Keep tests fast (< 1 second per test)
- Use in-memory database (already configured)
- Avoid real API calls (use mocks)
- Mark slow tests with `@pytest.mark.slow`

### 7. Documentation

- Write docstrings for test classes
- Add comments for complex test logic
- Document test data requirements
- Explain why edge cases are tested

## Troubleshooting

### Tests Fail with Database Errors

**Problem**: Database-related errors in tests

**Solution**:
- Ensure `db_session` fixture is used
- Check that tables are created (fixture handles this)
- Verify no external database connection is attempted

### Tests Fail with Authentication Errors

**Problem**: Authentication-related test failures

**Solution**:
- Use `authenticated_client` fixture for authenticated endpoints
- Check token format: `f"Bearer {access_token}"`
- Verify user fixture has correct permissions

### Tests Timeout

**Problem**: Tests exceed 300-second timeout

**Solution**:
- Check for infinite loops
- Verify mocks are set up correctly
- Use `pytest-timeout` to debug: `pytest --timeout=10`
- Mark slow tests with `@pytest.mark.slow`

### Coverage Not Showing

**Problem**: Coverage report shows 0%

**Solution**:
- Ensure `--cov=app` flag is used
- Check that source files are in `app/` directory
- Verify `pytest-cov` is installed
- Check coverage excludes in `pyproject.toml`

### Async Test Errors

**Problem**: Async tests fail with errors

**Solution**:
- Use `@pytest.mark.asyncio` decorator
- Ensure `asyncio_mode = "auto"` in config
- Use `await` for async calls
- Check FastAPI test client usage

### Import Errors

**Problem**: Cannot import modules in tests

**Solution**:
- Ensure you're in `backend/` directory
- Check `PYTHONPATH` if needed
- Verify `__init__.py` files exist
- Check relative imports

### Fixture Not Found

**Problem**: `pytest` says fixture not found

**Solution**:
- Ensure fixture is defined in `conftest.py`
- Check fixture name spelling
- Verify fixture scope (function, class, module)
- Check that `conftest.py` is in correct location

## Additional Resources

- [pytest Documentation](https://docs.pytest.org/)
- [pytest-asyncio Documentation](https://pytest-asyncio.readthedocs.io/)
- [FastAPI Testing](https://fastapi.tiangolo.com/tutorial/testing/)
- [pytest-cov Documentation](https://pytest-cov.readthedocs.io/)

---

**Last Updated**: December 2026  
**Test Framework**: pytest >= 9.2 (`backend/requirements-dev.txt`)  
**Coverage Tool**: pytest-cov  
**Target Coverage**: CI enforces `python -m coverage report --precision=6 --fail-under=69.99` on `app/`
