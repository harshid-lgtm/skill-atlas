// Node's --test runner executes each file in a child process. That is blocked
// in some Windows sandboxes, so all suites run in this single process instead.
import './catalog.test.ts';
import './taxonomy.test.ts';
import './ingest.test.ts';
import './tarball.test.ts';
