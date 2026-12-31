# jinsb-tweaks

Two tweaks for [jinsb](https://github.com/34306/jinsb), the tweak app for iOS: one for the dock, one for the Face ID lock icon.

| &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; | Tweak | What it does |
|---|---|---|
| <img src="docs/dockplus-icon.png" width="48" alt=""> | [DockPlus](#dockplus) | Hides the dock's background and fits up to eight icons |
| <img src="docs/lockicon-icon.png" width="48" alt=""> | [LockIcon](#lockicon) | Moves, resizes, recolors, or hides the Face ID lock icon on the lock screen, or turns it into a duck, an octopus, or a golden padlock |

## Install

You need [jinsb](https://github.com/34306/jinsb) on your iPhone.

1. Copy this address:

   ```
   https://raw.githubusercontent.com/cla33ic/jinsb-tweaks/main/public/repo.json
   ```

2. In jinsb, open **Sources**, tap **+**, paste the address, and tap **Add**.
3. Tap **cla33ic** in the list, then **GET** next to a tweak.

If your tweaks are already running, the new one starts right away. If not, it starts the next time you tap **Inject**. You'll find its switch and settings under **Tweaks**.

To check for updates, pull down in **Sources**. A tweak with a new version shows **UPDATE** instead of a check mark. If that tweak is already running, the new version only starts after you quit jinsb, open it again, and tap **Inject**.

## DockPlus

<img src="docs/dockplus.webp" width="590" alt="Four docks, one above the other: Apple's with its glass background, then three with no background: one with four full-size icons, one with six smaller ones, and one with eight at half size">

Apple's normal dock, then DockPlus with four, six, and eight icons, in the iOS Simulator.

- **Hide the dock background**: the icons sit right on the wallpaper.
- **Icons in the dock**: how many fit, from 4 (the normal dock) to 8. With more than four, the icons get smaller. With eight, they are half the usual size.

Good to know:

- Icons that no longer fit move to the first home screen page with room. If every page is full, they stay in the dock.
- When you turn the tweak off or restart your iPhone, the icons in spots 5 to 8 move to the home screen too, because only four fit without the tweak. They return to the dock once the tweak is running again. Icons that moved because you chose a lower number stay on the home screen.
- If jinsb is no longer running, the dock's background comes back, but the icons stay put until you turn the tweak off or restart your iPhone.
- DockPlus keeps folders in the first four spots, because iOS would break up a folder in spots 5 to 8 on restart. A fifth folder moves to the home screen.
- DockPlus doesn't move anything while you're arranging icons. It waits until you're done.
- Atria, which comes with jinsb, also changes the dock's layout and background. Don't use both for the dock.

Tested on an iPhone 16 with iOS 27.2.1. Other iPhones should work but haven't been tested. DockPlus isn't made for iPad or iPhone Duo.

## LockIcon

<img src="docs/lockicon.webp" width="590" alt="Three lock icons side by side, each locked in the top row and unlocked below: a sleeping duck that stands up, an octopus that uncrosses its arms and opens its eyes wide, and a golden padlock that swings open">

The duck, the octopus, and the golden padlock: locked at the top, unlocked below. Taken in the iOS Simulator and shown much larger than on an iPhone.

- **Lock icon**: "Lock screen" shows the lock where you want it, in the design, size, and color you choose. On iPhones with a Dynamic Island, the lock moves out of the island and onto the lock screen. "Apple's default" changes nothing. "Hidden" shows no lock at all.
- **Design**: Apple's lock, a duck, an octopus, or a golden padlock. The last three have their own animations for when your iPhone unlocks, locks again, or doesn't recognize your face.
- **Color**: the icon's original color, one of nine colors, or your own, entered as a hex code like `#FF9500`. A color you choose covers the whole icon.
- **Left or right** and **Up or down**: how far to move the lock from Apple's spot on the lock screen, in points. On iPhones with a Dynamic Island, that spot is just below the island. Negative values move the lock left or up.
- **Size (%)**: 100 is Apple's size.

Design, color, position, and size only work when **Lock icon** is set to "Lock screen." Face ID and your passcode work as before. When you turn the tweak off, or jinsb is no longer running, Apple's lock comes back.

If an iOS update changes how Apple draws the lock, LockIcon may show Apple's lock instead of the design you chose.

LockIcon needs an iPhone with Face ID. Version 1.0 and the color fix in 1.0.1 were tested on an iPhone 16 with iOS 27.2.1. Other iPhones with Face ID should work but haven't been tested. Version 1.1, which adds the duck, the octopus, and the golden padlock, has only been tested in the iOS Simulator so far.

## Build

The tweaks are in `source/`. jinsb reads `public/`, which is built from `source/`, so don't edit `public/` by hand. After a change, bump the version in the tweak's `package.json`. Then, with jinsb checked out next to this repo, run this from the `jinsb-tweaks` root:

```
../jinsb/tools/make_source.py source -o public
```
