# jinsb-tweaks

Tweaks by cla33ic for [jinsb](https://github.com/34306/jinsb), as a source for its Sources tab.

| tweak | what it does |
|---|---|
| LockIcon | moves, resizes, recolours or hides the Face ID lock on the lock screen (only for iPhones with Face ID) |

## LockIcon

- **Lock**: "Apple's default" changes nothing and is the setting it starts with. "Lock screen" shows the lock on the lock
  screen, with your position, size and colour; on an iPhone with a Dynamic Island it is then no longer in the island.
  "Hidden" shows no lock at all.
- **Left or right**, **Up or down**: counted from Apple's place under the Dynamic Island. Negative values move the lock left or up.
- **Size in percent**: 100 is Apple's size.
- **Colour**: Apple's, one of nine colours, or your own, written like `#FF9500`.

Position, size and colour only work with "Lock screen". Only the look changes; Face ID and the passcode work as before.
Switched off, or when jinsb is gone, the lock looks like Apple's again.

## Build

`public/` is what jinsb reads. After a change, raise the version in the tweak's `package.json` and build it again with
the tool of a jinsb checkout:

    ../jinsb/tools/make_source.py source -o public
