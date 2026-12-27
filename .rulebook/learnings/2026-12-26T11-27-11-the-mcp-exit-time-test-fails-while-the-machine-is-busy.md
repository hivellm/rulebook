# The MCP exit-time test fails while the machine is busy
**Source**: manual
**Date**: 2026-12-26
**Technique**: tests
**Check**: On that failure alone: read the CPU load and run the file by itself three times before looking for a cause
**Proven**: yes
**Retired**: Fixed: the test allows 1 s and the suite leaves cores free
tests/mcp-lifecycle.test.ts allows 100 ms and took 119 to 739 ms while other sessions kept the CPU at 100 %. Same code passed alone 3 of 3 and in a full run on a quiet machine. Not a defect of the change under test.