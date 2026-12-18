# Project Engineering Guidelines (`GEMINI.md`)

1. File Line Limits

- Every file must have a maximum of 200 lines.
- Exceptions: Markdown (".md"), YAML (".yaml", ".yml"), TOML (".toml"), and TXT (".txt") files.
- Files requiring more than 200 lines must be divided into smaller, functionally separated files.

2. Directory Naming

- Directory names must describe their function or responsibility.
- The website directory must be named "web".
- Every directory must have a clear functional purpose.

3. Direct Functional Organization

- Do not use generic root directories such as "src/" by default.
- Organize files directly into directories named after their actual functions.
- Each directory must represent a specific responsibility.
- Files must be placed according to their individual purpose.
- Avoid unnecessary directory nesting.

4. File Naming Conventions

- Use "kebab-case" for filenames by default.
- Filenames must clearly describe their specific responsibility.
- Avoid vague names such as "helper.ts", "utils.ts", "common.ts", or "misc.ts".
- Use names based on functionality rather than implementation order.
- Keep filenames consistent throughout the repository.
- Test files should correspond to the filename they test.

5. Code Quality

- Every function must have one clearly defined responsibility.
- Avoid unnecessarily large functions; split complex logic into smaller, meaningful functions.
- Avoid duplicated code. Reuse existing implementations when appropriate.
- Avoid unnecessary abstractions, dependencies, and design patterns.
- Use clear variable, function, class, and type names.
- Handle errors explicitly. Never silently ignore failures.
- Remove unused imports, variables, functions, and dead code.
- Prefer simple, readable implementations over unnecessarily clever solutions.
- Keep business logic separate from infrastructure and external service communication.
- Preserve existing project conventions unless an intentional change is approved.
- Before creating a new function or module, inspect the existing project to determine whether the required functionality already exists.

6. Project Inspection

1. Inspect Before Editing: Before modifying a project, inspect its directory structure, relevant files, dependencies, and existing implementation.
2. Understand Existing Architecture: Identify how components, modules, services, and directories interact.
3. Check Existing Implementations: Search for existing functions, modules, and utilities before creating replacements.
4. Verify Dependencies: Inspect "package.json", lockfiles, configuration files, and relevant dependency versions before introducing new dependencies.
5. Respect Existing Structure: Do not reorganize directories or rename files without a valid technical reason and approval.
6. Avoid Blind Modifications: Never modify files based solely on their filenames. Inspect their actual contents first.
7. Identify Dependencies: Before changing a function, determine which other files, modules, or services depend on it.
8. Report Findings: Before substantial modifications, summarize the relevant existing architecture and identify the files that will be affected.
9. Update Project Documentation: When approved changes affect the architecture, update the relevant documentation and project structure records.
10. Verify Before Proceeding: If the existing implementation is unclear or incomplete, investigate further instead of making assumptions.

Additional Protection:

- Never rewrite, replace, or delete an existing implementation when a smaller modification can achieve the requested result.

7. Change Approval & Scope Control

1. Follow the Requested Scope: Only work on files and functionality related to the user's task.
2. Present a Plan: Explain the intended changes before substantial implementation.
3. Request Approval: Obtain approval before making changes that go beyond the requested scope.
4. No Unauthorized Features: Never add features, dependencies, or architectural changes that were not requested or approved.
5. Preserve Existing Behavior: Avoid breaking existing functionality while implementing new changes.
6. Report Changes: List the files created, modified, or deleted after completing a task.
7. Report Limitations: Clearly explain unfinished work, errors, and anything that could not be verified.

Approval Model:

- Changes necessary to complete the explicitly requested task are already within the approved scope.
- Small internal refactoring necessary for the requested implementation may be performed without separate approval.
- New features, dependencies, database schema changes, architectural changes, and unrelated modifications require explicit user approval.
- If the implementation requires work beyond the approved scope, stop and explain the reason before proceeding.
- Never interpret a request as permission to make unrelated improvements.

8. Documentation & Codebase Mapping

1. Maintain a Codebase Map: Maintain a codebase map describing the repository's directory structure and file responsibilities.
2. Update After Structural Changes: Update the map whenever files or directories are created, deleted, renamed, or moved.
3. Keep Documentation Synchronized: Ensure documentation remains consistent with the actual implementation.
4. Verify Before Trusting: Never assume existing documentation is accurate without checking the actual files.
5. Document Architecture: Document important architectural decisions and explain how major components interact.
6. Avoid Duplicate Documentation: Reuse and update existing documentation instead of creating unnecessary duplicate documents.
7. Verify References: Confirm that referenced files and directories actually exist.

9. Testing & Verification

1. Inspect Available Tests: Check existing tests and testing conventions before adding or modifying tests.
2. Test New Functionality: Add appropriate tests for newly implemented functionality.
3. Test Existing Behavior: Verify that relevant existing functionality continues to work.
4. Run Available Checks: Use the project's existing test, lint, type-check, and build commands when applicable.
5. Fix Implementation Errors: Investigate and fix errors introduced by the changes.
6. Never Fake Results: Never claim a test, build, or verification passed without actually running it.
7. Report Test Results: Clearly identify passed, failed, skipped, and unexecuted checks.
8. Respect Environment Limitations: If a test cannot run because of missing credentials, unavailable services, or environmental restrictions, report that limitation.

10. Error Handling & Reliability

1. Handle Expected Errors: Identify possible failure points and handle expected errors explicitly.
2. Avoid Silent Failures: Never swallow errors without logging, reporting, or handling them appropriately.
3. Validate Inputs: Validate external inputs before processing them.
4. Protect Existing Data: Avoid destructive operations without appropriate safeguards.
5. Use Safe Defaults: Avoid unsafe assumptions when configuration or optional values are missing.
6. Provide Useful Error Messages: Errors should explain what failed without exposing secrets or sensitive information.
7. Handle External Service Failures: Account for network failures, timeouts, unavailable services, and invalid responses.
8. Clean Up Resources: Properly release resources such as file handles, connections, and temporary files.

11. Security & Secret Management

1. Never Hardcode Secrets: Never hardcode API keys, passwords, tokens, or other secrets in source code.
2. Use Secret Management: Use environment variables or an appropriate secret-management system.
3. Protect Logs and Responses: Never expose secrets in logs, error messages, or API responses.
4. Validate Untrusted Input: Validate and sanitize untrusted input before processing them.
5. Enforce Access Control: Apply appropriate authentication and authorization to protected operations.
6. Least Privilege: Grant only the permissions necessary when accessing external services.
7. Protect Git Repositories: Never commit ".env" files or other secret-containing files to Git.
8. Check Dependencies: Inspect dependencies and avoid introducing known vulnerable packages.
9. Protect User Data: Handle sensitive user data carefully and avoid collecting unnecessary information.
10. Preserve Security Protections: Never disable security protections merely to make an implementation work.

12. Configuration & Environment Management

1. Separate Configuration: Keep configuration separate from application logic.
2. Use Environment Variables: Use environment variables for environment-specific settings.
3. Provide Environment Examples: Maintain a ".env.example" containing required variable names and safe placeholder values, never real secrets.
4. Validate Configuration: Validate required environment variables when the application starts.
5. Avoid Hardcoded Deployment Settings: Avoid hardcoding deployment URLs, ports, database connections, and provider-specific settings.
6. Separate Environments: Keep development, testing, and production configurations appropriately separated.
7. Document Configuration: Document every required environment variable, its purpose, and whether it is mandatory.
8. Use Safe Defaults: Provide safe defaults only when appropriate; never silently substitute missing critical configuration.
9. Maintain Configuration Consistency: Keep configuration consistent across modules and services.
10. Avoid Duplicate Configuration: Avoid duplicating configuration values in multiple places.
