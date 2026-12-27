#!/usr/bin/env bash
set -uo pipefail

ROOT="$(git rev-parse --show-toplevel 2>/dev/null || pwd)"
cd "$ROOT"

PASS=0
FAIL=0
SKIP=0

pass() { echo "[PASS] $1"; PASS=$((PASS + 1)); }
fail() { echo "[FAIL] $1"; FAIL=$((FAIL + 1)); }
skip() { echo "[SKIP] $1"; SKIP=$((SKIP + 1)); }

run_check() {
    local name="$1"
    shift
    echo
    echo "========== $name =========="
    if "$@"; then
        pass "$name"
    else
        fail "$name"
    fi
}

echo "=================================================="
echo " PART 5: TESTS AND DOCUMENTATION VERIFICATION"
echo "=================================================="
echo "Repository: $ROOT"
echo "Date: $(date)"
echo

# --------------------------------------------------
# 1. Repository and required files
# --------------------------------------------------

for file in \
    README.md \
    .github/workflows/ci.yml \
    postman/AI-Tutor-Admin-and-Student.postman_collection.json
do
    if [[ -f "$file" ]]; then
        pass "Required file exists: $file"
    else
        fail "Required file missing: $file"
    fi
done

# --------------------------------------------------
# 2. Python linting and formatting
# --------------------------------------------------

if [[ -x ".venv/bin/ruff" ]]; then
    RUFF=".venv/bin/ruff"
elif command -v ruff >/dev/null 2>&1; then
    RUFF="ruff"
else
    RUFF=""
fi

if [[ -n "$RUFF" ]]; then
    run_check "Ruff lint" "$RUFF" check . --exclude .venv
    run_check "Ruff formatting" "$RUFF" format --check app tests
else
    skip "Ruff unavailable"
fi

# --------------------------------------------------
# 3. Pytest
# --------------------------------------------------

if [[ -x ".venv/bin/pytest" ]]; then
    PYTEST=".venv/bin/pytest"
elif command -v pytest >/dev/null 2>&1; then
    PYTEST="pytest"
else
    PYTEST=""
fi

if [[ -n "$PYTEST" ]]; then
    run_check "Python pytest suite" "$PYTEST" -q
else
    skip "pytest unavailable"
fi

# --------------------------------------------------
# 4. PostgreSQL 16 CI configuration
# --------------------------------------------------

CI=".github/workflows/ci.yml"

if [[ -f "$CI" ]]; then
    if grep -Eq 'postgres(:|@|[[:space:]])*16|postgres:16' "$CI"; then
        pass "PostgreSQL 16 referenced in GitHub Actions"
    else
        fail "PostgreSQL 16 not detected in CI workflow"
    fi

    if grep -Eq 'alembic[[:space:]]+upgrade[[:space:]]+head' "$CI"; then
        pass "Alembic upgrade head configured in CI"
    else
        fail "Alembic migration command not detected in CI"
    fi

    if grep -Eq 'pytest' "$CI"; then
        pass "pytest configured in GitHub Actions"
    else
        fail "pytest missing from GitHub Actions"
    fi
else
    skip "CI workflow unavailable"
fi

# Run migrations only against an explicitly supplied test database.
if [[ -n "${PART5_TEST_DATABASE_URL:-}" ]]; then
    if [[ "$PART5_TEST_DATABASE_URL" =~ ^postgres(ql)?:// ]]; then
        echo
        echo "========== POSTGRESQL TEST MIGRATIONS =========="
        echo "Using explicitly supplied PART5_TEST_DATABASE_URL."
        echo "This database will be modified by Alembic."
        if DATABASE_URL="$PART5_TEST_DATABASE_URL" \
            .venv/bin/alembic upgrade head; then
            pass "PostgreSQL migrations"
        else
            fail "PostgreSQL migrations"
        fi
    else
        fail "PART5_TEST_DATABASE_URL is not a PostgreSQL URL"
    fi
else
    skip "Live PostgreSQL migration test: set PART5_TEST_DATABASE_URL to a disposable PostgreSQL 16 test database"
fi

# --------------------------------------------------
# 5. Postman collection
# --------------------------------------------------

POSTMAN="postman/AI-Tutor-Admin-and-Student.postman_collection.json"

if [[ -f "$POSTMAN" ]]; then
    if python3 - "$POSTMAN" <<'PY'
import json
import re
import sys
from pathlib import Path

path = Path(sys.argv[1])
data = json.loads(path.read_text())

assert isinstance(data, dict), "Collection root must be an object"
assert "item" in data, "Collection has no request items"

def walk(items):
    for item in items:
        if "request" in item:
            yield item
        yield from walk(item.get("item", []))

requests = list(walk(data["item"]))
assert requests, "No requests found in collection"

text = json.dumps(data)

# Reject actual JWT-looking strings.
assert not re.search(
    r"eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}",
    text,
), "Possible real JWT token found"

# Reject common hardcoded secret assignments.
for pattern in (
    r'(?i)"(access_token|refresh_token|api_key|password)"\s*:\s*"(?!{{)[^"]{12,}"',
):
    assert not re.search(pattern, text), "Possible hardcoded credential found"

print(f"Valid JSON. Requests found: {len(requests)}")
PY
    then
        pass "Postman JSON syntax and credential scan"
    else
        fail "Postman JSON or credential scan"
    fi
else
    skip "Postman collection unavailable"
fi

# --------------------------------------------------
# 6. README documentation
# --------------------------------------------------

if [[ -f README.md ]]; then
    if grep -Eiq 'flutter' README.md; then
        pass "README mentions Flutter"
    else
        fail "README missing Flutter documentation"
    fi

    if grep -Eiq 'flutter (pub get|run|test|analyze|build)' README.md; then
        pass "README includes Flutter commands"
    else
        fail "README missing Flutter setup/run/test commands"
    fi

    if grep -Eiq 'chrome' README.md; then
        pass "README documents Chrome testing"
    else
        fail "README does not document Chrome testing"
    fi

    if grep -Eiq 'emulator' README.md; then
        pass "README mentions Android emulator testing status"
    else
        fail "README does not explain emulator testing status"
    fi

    if grep -Eiq 'registration.*(parent|parents)|(parent|parents).*registration' README.md; then
        pass "README contains parent registration information"
    else
        fail "README parent registration statement not detected"
    fi
fi

# --------------------------------------------------
# 7. Web tests
# --------------------------------------------------

if [[ -d tests/web ]]; then
    if [[ -f tests/web/package-lock.json ]]; then
        echo
        echo "========== LEGACY WEB TESTS =========="
        (
            cd tests/web &&
            if [[ -f "$HOME/.nvm/nvm.sh" ]]; then
                source "$HOME/.nvm/nvm.sh"
                nvm use 20.20.2 >/dev/null
            fi
            npm ci &&
            npm test
        )
        if [[ $? -eq 0 ]]; then
            pass "Legacy web tests"
        else
            fail "Legacy web tests"
        fi
    else
        skip "Legacy web package-lock.json missing"
    fi
else
    skip "Legacy web test directory missing"
fi

# --------------------------------------------------
# 8. React frontend
# --------------------------------------------------

REACT_DIR=""

while IFS= read -r package; do
    if [[ "$package" == *"/tests/"* || "$package" == *"/node_modules/"* ]]; then
        continue
    fi

    if node -e '
      const p=require(process.argv[1]);
      process.exit(p.scripts?.build && p.scripts?.test ? 0 : 1)
    ' "$ROOT/$package" 2>/dev/null; then
        REACT_DIR="$(dirname "$package")"
        break
    fi
done < <(find . -name package.json \
    -not -path '*/node_modules/*' \
    -not -path './.venv/*' | sort)

if [[ -n "$REACT_DIR" ]]; then
    echo
    echo "========== REACT TESTS =========="
    echo "React directory: $REACT_DIR"

    (
        cd "$ROOT/$REACT_DIR"
        npm ci || exit 1

        node -e '
          const p=require("./package.json");
          process.exit(p.scripts?.lint ? 0 : 1)
        ' && npm run lint || exit 1

        npm test -- --run || exit 1
        npm run build
    )

    if [[ $? -eq 0 ]]; then
        pass "React lint, tests, and production build"
    else
        fail "React lint, tests, or production build"
    fi
else
    skip "React package with build and test scripts not found"
fi

# --------------------------------------------------
# 9. Flutter tests
# --------------------------------------------------

FLUTTER_DIR=""

while IFS= read -r file; do
    FLUTTER_DIR="$(dirname "$file")"
    break
done < <(find . -name pubspec.yaml \
    -not -path '*/.dart_tool/*' \
    -not -path '*/build/*' | sort)

if [[ -n "$FLUTTER_DIR" ]]; then
    echo
    echo "========== FLUTTER TESTS =========="
    echo "Flutter directory: $FLUTTER_DIR"

    if command -v flutter >/dev/null 2>&1; then
        (
            cd "$ROOT/$FLUTTER_DIR"
            flutter pub get &&
            flutter analyze &&
            flutter test
        )

        if [[ $? -eq 0 ]]; then
            pass "Flutter dependencies, analysis, and tests"
        else
            fail "Flutter verification"
        fi
    else
        skip "Flutter SDK unavailable"
    fi
else
    fail "Flutter pubspec.yaml not found"
fi

# --------------------------------------------------
# 10. GitHub Actions Flutter and web CI configuration
# --------------------------------------------------

if [[ -d .github/workflows ]]; then
    WORKFLOWS="$(grep -R -h -E 'flutter test|npm test|npm run build|npm ci' \
        .github/workflows 2>/dev/null || true)"

    if grep -R -Eq 'flutter test' .github/workflows; then
        pass "Flutter tests referenced in GitHub Actions"
    else
        fail "Flutter tests missing from GitHub Actions"
    fi

    if grep -R -Eq 'npm test|npm run test' .github/workflows; then
        pass "Web/React tests referenced in GitHub Actions"
    else
        fail "Web/React tests missing from GitHub Actions"
    fi

    if grep -R -Eq 'npm run build' .github/workflows; then
        pass "Frontend build referenced in GitHub Actions"
    else
        skip "Frontend build command not detected in CI"
    fi
fi

# --------------------------------------------------
# 11. Final report
# --------------------------------------------------

echo
echo "=================================================="
echo " PART 5 VERIFICATION SUMMARY"
echo "=================================================="
echo "PASS: $PASS"
echo "FAIL: $FAIL"
echo "SKIP: $SKIP"
echo

if [[ "$FAIL" -eq 0 && "$SKIP" -eq 0 ]]; then
    echo "RESULT: ALL AUTOMATED CHECKS PASSED"
elif [[ "$FAIL" -eq 0 ]]; then
    echo "RESULT: NO FAILURES, BUT SOME CHECKS WERE SKIPPED"
else
    echo "RESULT: VERIFICATION INCOMPLETE — FIX FAILURES"
fi

echo
echo "Note: Passing this script does not prove every Part 1/2 fix"
echo "has a dedicated regression test or that remote GitHub CI passed."

[[ "$FAIL" -eq 0 ]]
