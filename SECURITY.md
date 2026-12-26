# Security

**Found a problem?** Please don't post it publicly first. Use **Security → Report a vulnerability** on this repository, and say what someone could do and how to repeat it.

## How Stratagem protects you

- **No accounts, passwords or server.** The website is plain files on GitHub Pages. There is no user database to steal.
- **Your progress stays in your browser.** Your username is only sent to chess.com, to ask for your public games.
- **Only its own code can run.** A Content-Security-Policy blocks scripts from anywhere else, and the only other site the page may contact is `api.chess.com`.
- **Outside text is never treated as code.** Names and openings go on the page as plain text.
- **Backup files aren't trusted.** Restore rebuilds everything field by field and replays every move on a real board.
- **Libraries are included, not loaded from other sites.** A test checks that they match the official releases.
- **The optional local version** only answers this computer, and refuses requests from other websites.

## Limits

No app is unhackable. Anyone who can use your browser profile can see your progress, and it isn't encrypted there.
