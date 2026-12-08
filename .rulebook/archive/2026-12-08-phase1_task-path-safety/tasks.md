## 1. Implementation
- [x] 1.1 Add resolveTaskDir() validating id + containment; use it in every TaskManager method that joins a task path (getTaskPath, create, load, validate, archive, updateStatus, ask/answer, metadata, show, delete)
- [x] 1.2 Regression tests: deleteTask("../specs") and other traversal ids throw and delete nothing
- [x] 1.3 Fix src/index.ts config command not passing options.disable; test it

## 2. Tail (docs + tests — check or waive with tailWaiver)
- [x] 2.1 Update or create documentation covering the implementation
- [x] 2.2 Write tests covering the new behavior
- [x] 2.3 Run tests and confirm they pass
