# Security

## What counts

Report a problem in any of these:

- **Save files.** The game reads a save file when you use Import, and it reads the saves in the browser's storage whenever it starts. A stored save is as much in scope as an imported one. A file or a stored save that makes the game crash, run code, or damage other saves is a security problem.
- **The page's content security policy.** The game page carries a policy that lets it load sound from the page's own origin, and images only as data held in the page itself: no code from anywhere else, no network connections and no requests to other sites. Chromium treats every file opened from disk as one origin, so on such a page "its own origin" covers any local file, not only the `music` and `voice` folders beside the page; only the game's own code chooses what it loads (`docs/ARCHITECTURE.md`, section 7.1). A way around it is a security problem.
- **The build and test tools.** The scripts in `tools/` and the pinned development dependencies they use.

## How to report

Use the contact form at agenticplumbline.com. Do not open a public issue or pull request for a security problem. Say which of the three areas it is, the steps to reproduce it, the browser and version, and the version of the game. Do not put real personal data in a report, and do not attach a save that holds any: a save made for the report, with a made-up hero name, is enough.

No response time is promised.

## Which version is supported

Only the latest release.

## Not security problems

A bug that does not let anyone reach beyond the game is not a security problem. Report it as a GitHub issue, as [`CONTRIBUTING.md`](CONTRIBUTING.md) describes.
