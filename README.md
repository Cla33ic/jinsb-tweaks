# jinsb-tweaks

Tweaks by cla33ic for [jinsb](https://github.com/34306/jinsb), as a source for its Sources tab.

| tweak | what it does |
|---|---|
| DockPlus | hides the dock's background and makes room for up to eight icons (not for the iPhone Duo) |
| LockIcon | moves, resizes, recolours or hides the Face ID lock on the lock screen (only for iPhones with Face ID) |

## DockPlus

- **Hide the dock background**: the icons stand on the wallpaper.
- **Icons in the dock**: how many fit, 4 (the normal dock) to 8. From the fifth icon on they get smaller; eight are half as large.

Icons that no longer fit move to the first home screen page with a free place. This happens with a lower number, with the
tweak switched off, and after a restart until jinsb runs again. After a restart or when it is switched on again, the tweak
puts them back into the dock; after a lower number they stay on the home screen. If the home screen is full, they stay in
the dock.

Folders always stand in the first four places. At a restart iOS would break up a folder in places 5 to 8 and leave its apps
loose on the home screen, so the tweak lets such a folder change places with an app. A fifth folder moves to the home
screen. While you arrange icons nothing is moved; it happens when you are done.

Atria sets the dock's icons too. Do not use both for the dock.

Tested on an iPhone 16 with iOS 27.2.1. Other iPhones should work but are not tested. DockPlus is not made for the iPad or
the iPhone Duo.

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
