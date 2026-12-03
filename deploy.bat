@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title Student Pass-Fail System - Deploy to Vercel
color 0A

set "EXPECTED_HTTPS=https://github.com/Mr-Sundar-Maity/Student-Pass-Fail-System.git"
set "EXPECTED_HTTPS_SHORT=https://github.com/Mr-Sundar-Maity/Student-Pass-Fail-System"
set "EXPECTED_SSH=git@github.com:Mr-Sundar-Maity/Student-Pass-Fail-System.git"
set "EXPECTED_SSH_SHORT=git@github.com:Mr-Sundar-Maity/Student-Pass-Fail-System"
set "SOURCE_DIR=%CD%"
set "WORK_DIR=%CD%"
set "SOURCE_ONLY=0"

echo ==============================================
echo       STUDENT PASS-FAIL SYSTEM DEPLOY
echo ==============================================
echo.

where git >nul 2>nul
if errorlevel 1 (
    echo ERROR: Git is not installed or is not in PATH.
    goto :failed
)

git rev-parse --is-inside-work-tree >nul 2>nul
if not errorlevel 1 goto :git_ready

set "SOURCE_ONLY=1"
set "WORK_DIR=%TEMP%\StudentPassFailSystemDeploy"
echo No Git checkout detected in the project folder.
echo A temporary Git clone will be used for the deploy.

if exist "%WORK_DIR%" goto :existing_clone
git clone --branch main --single-branch "%EXPECTED_HTTPS%" "%WORK_DIR%"
if errorlevel 1 goto :failed
goto :git_ready

:existing_clone
git -C "%WORK_DIR%" rev-parse --is-inside-work-tree >nul 2>nul
if errorlevel 1 (
    echo ERROR: The temporary deploy folder already exists but is not a Git checkout:
    echo   %WORK_DIR%
    echo Rename that folder and run deploy.bat again.
    goto :failed
)

:git_ready
cd /d "%WORK_DIR%"
git rev-parse --is-inside-work-tree >nul 2>nul
if errorlevel 1 goto :failed

set "ORIGIN="
for /f "delims=" %%R in ('git remote get-url origin 2^>nul') do set "ORIGIN=%%R"
if not defined ORIGIN (
    echo ERROR: No Git remote named origin is configured.
    goto :failed
)

if /I "%ORIGIN%"=="%EXPECTED_HTTPS%" goto :remote_ok
if /I "%ORIGIN%"=="%EXPECTED_HTTPS_SHORT%" goto :remote_ok
if /I "%ORIGIN%"=="%EXPECTED_SSH%" goto :remote_ok
if /I "%ORIGIN%"=="%EXPECTED_SSH_SHORT%" goto :remote_ok
echo ERROR: origin points to an unexpected repository:
echo   %ORIGIN%
echo Expected Mr-Sundar-Maity/Student-Pass-Fail-System.
goto :failed

:remote_ok
for /f "delims=" %%B in ('git branch --show-current') do set "BRANCH=%%B"
if /I not "%BRANCH%"=="main" (
    echo ERROR: Deploy from the main branch. Current branch: %BRANCH%
    goto :failed
)

if "%SOURCE_ONLY%"=="0" goto :fetch_updates
echo Preparing the temporary clone for Windows line endings...
git config core.autocrlf false
if errorlevel 1 goto :failed
git reset --hard HEAD
if errorlevel 1 goto :failed

:fetch_updates

echo [1/5] Checking GitHub for newer commits...
git fetch origin main
if errorlevel 1 goto :failed

if "%SOURCE_ONLY%"=="0" goto :verify_ancestry
git reset --hard origin/main
if errorlevel 1 goto :failed
for /f "delims=" %%E in ('git log -1 --format^=%%ae origin/main') do set "SAFE_EMAIL=%%E"
if not defined SAFE_EMAIL (
    echo ERROR: Could not read the GitHub noreply email from origin/main.
    goto :failed
)
git config user.email "%SAFE_EMAIL%"
if errorlevel 1 goto :failed

:verify_ancestry
git merge-base --is-ancestor origin/main HEAD
if errorlevel 1 (
    echo ERROR: Local main is behind or has diverged from GitHub.
    echo Sync safely with: git pull --ff-only origin main
    goto :failed
)

if "%SOURCE_ONLY%"=="0" goto :check_changes
echo.
echo Syncing project files to the temporary Git clone...
robocopy "%SOURCE_DIR%" "%WORK_DIR%" /MIR /COPY:DAT /R:1 /W:1 /XD .git node_modules .output .tanstack .wrangler .vercel .firebase .nitro dist dist-ssr coverage .cache /XF .env .env.* .dev.vars AGENTS.md AGENTS.override.md
if errorlevel 8 goto :failed

:check_changes
set "AHEAD=0"
for /f "delims=" %%N in ('git rev-list --count origin/main..HEAD') do set "AHEAD=%%N"
set "HAS_CHANGES="
for /f "delims=" %%F in ('git status --porcelain') do set "HAS_CHANGES=1"

if defined HAS_CHANGES goto :preflight
if not "%AHEAD%"=="0" goto :preflight
echo Nothing new to deploy. The working tree and GitHub main are already in sync.
goto :success

:preflight
echo.
echo [2/5] Installing dependencies and checking the project...
if "%SOURCE_ONLY%"=="1" (
    cd /d "%SOURCE_DIR%"
) else (
    cd /d "%WORK_DIR%"
)

where bun >nul 2>nul
if not errorlevel 1 goto :bun_checks

where npm >nul 2>nul
if errorlevel 1 (
    echo ERROR: Install Bun or Node.js with npm, then retry.
    goto :failed
)
call npm install --no-package-lock --no-audit --no-fund
if errorlevel 1 goto :failed
call npm run typecheck
if errorlevel 1 goto :failed
call npm run build
if errorlevel 1 goto :failed
goto :stage_changes

:bun_checks
call bun install --frozen-lockfile
if errorlevel 1 goto :failed
call bun run typecheck
if errorlevel 1 goto :failed
call bun run build
if errorlevel 1 goto :failed

:stage_changes
cd /d "%WORK_DIR%"
echo.
echo [3/5] Staging project changes...
git add -A
if errorlevel 1 goto :failed

git diff --cached --quiet
if errorlevel 1 goto :commit_changes
goto :push_changes

:commit_changes
echo.
echo [4/5] Creating a deployment commit...
git commit -m "Deploy Student Pass-Fail System"
if errorlevel 1 goto :failed

:push_changes
echo.
echo [5/5] Pushing main to GitHub...
git push origin main
if errorlevel 1 goto :failed

:success
color 0A
echo.
echo ==============================================
echo             DEPLOY PUSH COMPLETE
echo ==============================================
echo Vercel will build and deploy the pushed main branch automatically.
echo Check the Vercel project dashboard to confirm deployment is ready.
echo.
pause
exit /b 0

:failed
color 0C
echo.
echo ==============================================
echo                 DEPLOY FAILED
echo ==============================================
echo Fix the reported issue above and run deploy.bat again.
echo.
pause
exit /b 1
