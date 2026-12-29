# Contributing

Bug reports, new checks and corrections to the directory list are all welcome.

```bash
git clone https://github.com/cptiwari20/seo-autopilot
cd seo-autopilot
npm install
npm test
node bin/seo.js audit https://example.org
```

- **A new check** needs a clear reason it matters, a fix the reader can act on, and a test. If it is not a ranking factor, say so in its text. Most page checks live in `src/checks.js`.
- **A new integration** must work without its key: skip quietly and say what is missing.
- **Anything that sends data outside the user's computer** must list what it will send and wait for `--yes`.
- Do not add claims about rankings, or scores that Google does not publish.
- Keep dependencies few. The project has three.

The listing form tests open Google Chrome, so it needs to be installed.
