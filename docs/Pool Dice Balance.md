# Pool Dice Balance

Each cell lists printed pips and expected points. Scores are based on Cinderbound’s face model with shared Block, all-enemy Cleave, and Pool’s activation rules.
Discovery target is **24 points per die**, within **±0.75**. Standard Damage and Block cap is nine pips.
All 128 standalone authored source kits were screened. 41 passed and 87 were excluded.
Source names and locations identify audit entries. The playable catalogue uses original Reedmark names and existing Reedmark effect visuals.

## Starter bag

| Die | Copies | Left | Center | Top | Bottom | Right | Far right | Total | Mean per roll |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Pool Sword | 4 | 4 / 4 | 3 / 3 | 2 / 2 | 2 / 2 | 1 / 1 | 0 / 0 | 12 | 2 |
| Pool Shield | 4 | 4 / 4 | 3 / 3 | 2 / 2 | 2 / 2 | 1 / 1 | 0 / 0 | 12 | 2 |
| Pool Sidearm | 2 | 4 / 4 | 3 / 3 | 2 / 2 | 2 / 2 | 1 / 1 | 0 / 0 | 12 | 2 |

## Reproduce the report

`python scripts/read-pool-kits.py "<SnD Reference path>" | npm run balance:pool`

Pass `-- --check` to verify the checked-in outputs, or `-- --coverage=<path>` to compare the extracted faces with Cinderbound’s coverage JSON.

## Discovery dice

| Source kit | Reedmark die | Left | Center | Top | Bottom | Right | Far right | Total | Gap | Cap exception |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Tinder (HeroTypeBlobGreen.java:49) | Kindling | 16 / 5.6 | 16 / 5.6 | 3 / 0 | 3 / 0 | 15 / 12.3 | 0 / 0 | 23.5 | -0.5 | 16 |
| Reflection (HeroTypeBlobGreen.java:54) | Hollow Mirror | 23 / 19.926 | 0 / 2.05 | 0 / 0 | 0 / 0 | 0 / 2.05 | 0 / 0 | 24.026 | 0.026 | 23 |
| Housecat (HeroTypeBlobGreen.java:59) | Rooftop Claws | 9 / 9 | 4 / 6.6 | 0 / 0 | 0 / 0 | 5 / 8.25 | 0 / 0 | 23.85 | -0.15 | — |
| Coffin (HeroTypeBlobGreen.java:130) | Spike Case | 4 / 6.65 | 6 / 4.92 | 3 / 2.46 | 4 / 3.28 | 9 / 3.15 | 9 / 3.15 | 23.61 | -0.39 | — |
| Alien (HeroTypeBlobGreen.java:135) | Far Loom | 3 / 4.8 | 5 / 5 | 5 / 5 | 5 / 5 | 4 / 4 | 0 / 0 | 23.8 | -0.2 | — |
| Tainted (HeroTypeBlobGreen.java:158) | Fume Vial | 0 / 0 | 0 / 4 | 3 / 4.95 | 3 / 4.95 | 3 / 6.9 | 3 / 3 | 23.8 | -0.2 | — |
| Luggage (HeroTypeBlobGreen.java:163) | Ballast Box | 12 / 12 | 12 / 12 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 24 | 0 | 12 |
| Defender (HeroTypeBlobGrey.java:24) | Ditch Guard | 9 / 9 | 6 / 6 | 3 / 3 | 3 / 3 | 3 / 3 | 0 / 0 | 24 | 0 | — |
| Buckle (HeroTypeBlobGrey.java:28) | Buried Plate | 5 / 7 | 6 / 5.7 | 6 / 6 | 6 / 6 | 0 / 0 | 0 / 0 | 24.7 | 0.7 | — |
| Knight (HeroTypeBlobGrey.java:55) | Armored Oath | 6 / 7.45 | 7 / 8.45 | 5 / 4.1 | 5 / 4.1 | 0 / 0 | 0 / 0 | 24.1 | 0.1 | — |
| Armorer (HeroTypeBlobGrey.java:62) | Rivet Smith | 6 / 5.7 | 7 / 7 | 2 / 2 | 2 / 2 | 2 / 3.6 | 2 / 3.6 | 23.9 | -0.1 | — |
| Bard (HeroTypeBlobGrey.java:68) | River Chime | 4 / 8 | 1 / 6 | 2 / 2 | 2 / 2 | 3 / 6 | 0 / 0 | 24 | 0 | — |
| Guardian (HeroTypeBlobGrey.java:82) | Floodgate | 4 / 4 | 2 / 3.3 | 6 / 8.1 | 6 / 8.1 | 0 / 0 | 0 / 0 | 23.5 | -0.5 | — |
| Warden (HeroTypeBlobGrey.java:95) | Wall Patrol | 7 / 7 | 5 / 5 | 3 / 3 | 3 / 3 | 4 / 4 | 2 / 2 | 24 | 0 | — |
| Stalwart (HeroTypeBlobGrey.java:127) | Iron Watch | 3 / 4.95 | 4 / 6.6 | 2 / 2 | 2 / 2 | 2 / 3.4 | 6 / 4.92 | 23.87 | -0.13 | — |
| Scoundrel (HeroTypeBlobOrange.java:32) | Broken Compass | 7 / 11.55 | 7 / 12.25 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 23.8 | -0.2 | — |
| Clumsy (HeroTypeBlobOrange.java:44) | Brittle Blade | 3 / 6 | 1 / 0 | 3 / 4.95 | 4 / 6.6 | 3 / 6 | 1 / 0 | 23.55 | -0.45 | — |
| Gambler (HeroTypeBlobOrange.java:59) | Fortune Cut | 9 / 9 | 8 / 8 | 0 / 0 | 0 / 0 | 7 / 7 | 0 / 0 | 24 | 0 | — |
| Rogue (HeroTypeBlobOrange.java:73) | Adder Step | 4 / 5 | 1 / 2 | 2 / 4.6 | 2 / 4.6 | 2 / 4 | 0 / 4 | 24.2 | 0.2 | — |
| Ninja (HeroTypeBlobOrange.java:99) | Veil Needle | 4 / 6.8 | 3 / 4.2 | 3 / 4.2 | 3 / 4.2 | 0 / 4 | 0 / 0 | 23.4 | -0.6 | — |
| Juggler (HeroTypeBlobOrange.java:105) | Tumbling Knives | 4 / 8 | 4 / 8 | 2 / 4 | 2 / 4 | 1 / 0 | 0 / 0 | 24 | 0 | — |
| Ludus (HeroTypeBlobOrange.java:113) | Sixfold Edge | 7 / 7 | 6 / 6 | 5 / 5 | 3 / 3 | 1 / 1 | 2 / 2 | 24 | 0 | — |
| Dancer (HeroTypeBlobOrange.java:127) | Turning Heel | 2 / 3.3 | 1 / 6 | 1 / 2 | 1 / 2 | 6 / 6 | 0 / 4 | 23.3 | -0.7 | — |
| Fencer (HeroTypeBlobOrange.java:132) | Spire Point | 5 / 7 | 2 / 3.3 | 3 / 5.1 | 3 / 5.1 | 0 / 4 | 0 / 0 | 24.5 | 0.5 | — |
| Agent (HeroTypeBlobOrange.java:155) | Hidden Mechanism | 3 / 3.526 | 1 / 2.8 | 5 / 5.75 | 5 / 5.75 | 2 / 5.6 | 0 / 0 | 23.426 | -0.574 | — |
| Fighter (HeroTypeBlobYellow.java:22) | Causeway Blade | 6 / 6 | 6 / 6 | 3 / 3 | 3 / 3 | 3 / 3 | 3 / 3 | 24 | 0 | — |
| Brigand (HeroTypeBlobYellow.java:26) | Tollkeeper | 7 / 5.74 | 7 / 5.74 | 2 / 3.6 | 2 / 3.6 | 2 / 2 | 3 / 3 | 23.68 | -0.32 | — |
| Lazy (HeroTypeBlobYellow.java:30) | Counterweight | 12 / 12 | 12 / 12 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 24 | 0 | 12 |
| Ruffian (HeroTypeBlobYellow.java:32) | Riot Spur | 9 / 3.15 | 4 / 6.6 | 3 / 3 | 4 / 4 | 7 / 7 | 0 / 0 | 23.75 | -0.25 | — |
| Brute (HeroTypeBlobYellow.java:50) | Gate Ram | 3 / 5.4 | 3 / 5.4 | 5 / 4.75 | 5 / 4.75 | 0 / 3 | 0 / 0 | 23.3 | -0.7 | — |
| Gladiator (HeroTypeBlobYellow.java:64) | Opening Guard | 4 / 5.4 | 2 / 2.7 | 3 / 5.4 | 4 / 7.2 | 4 / 4 | 0 / 0 | 24.7 | 0.7 | — |
| Soldier (HeroTypeBlobYellow.java:69) | Rank Steel | 5 / 5 | 5 / 5 | 3 / 3 | 3 / 3 | 4 / 4 | 4 / 4 | 24 | 0 | — |
| Whirl (HeroTypeBlobYellow.java:73) | Windwheel | 2 / 3.3 | 8 / 8 | 3 / 4.95 | 3 / 4.95 | 3 / 3 | 0 / 0 | 24.2 | 0.2 | — |
| Scrapper (HeroTypeBlobYellow.java:77) | Platebreaker | 4 / 4.8 | 4 / 4.8 | 5 / 6.45 | 6 / 7.45 | 0 / 0 | 0 / 0 | 23.5 | -0.5 | — |
| Sinew (HeroTypeBlobYellow.java:80) | Rivet Chain | 2 / 4.455 | 4 / 4 | 7 / 5.74 | 7 / 5.74 | 4 / 4 | 0 / 0 | 23.935 | -0.065 | — |
| Brawler (HeroTypeBlobYellow.java:93) | Kiln Fist | 4 / 5.45 | 3 / 5.4 | 2 / 3.3 | 3 / 4.3 | 3 / 5.4 | 0 / 0 | 23.85 | -0.15 | — |
| Leader (HeroTypeBlobYellow.java:103) | Muster Bell | 0 / 4 | 4 / 6.2 | 4 / 4 | 4 / 4 | 3 / 5.4 | 0 / 0 | 23.6 | -0.4 | — |
| Veteran (HeroTypeBlobYellow.java:105) | Old Standard | 5 / 5 | 5 / 5 | 3 / 3 | 3 / 3 | 4 / 4 | 4 / 4 | 24 | 0 | — |
| Bash (HeroTypeBlobYellow.java:108) | Lock Hammer | 8 / 6.56 | 2 / 3.45 | 6 / 5.7 | 6 / 5.7 | 0 / 3 | 0 / 0 | 24.41 | 0.41 | — |
| Captain (HeroTypeBlobYellow.java:113) | Ford Marshal | 4 / 5 | 1 / 2.2275 | 6 / 6 | 6 / 6 | 2 / 4.455 | 0 / 0 | 23.6825 | -0.3175 | — |
| Wanderer (HeroTypeBlobYellow.java:133) | Waystone | 2 / 3.5 | 3 / 4.2 | 5 / 6.4 | 5 / 6.4 | 3 / 4.2 | 0 / 0 | 24.7 | 0.7 | — |

## Excluded kits

| Source kit | Reason |
| --- | --- |
| Mage (HeroTypeBlobBlue.java:28) | left: mana, center: mana, top: mana, bottom: mana |
| Prodigy (HeroTypeBlobBlue.java:35) | left: revive, manaGain, center: mana, top: mana, bottom: mana |
| Meddler (HeroTypeBlobBlue.java:44) | left: mana, center: mana, top: mana, bottom: mana, right: mana, boned, far: mana, boned |
| Student (HeroTypeBlobBlue.java:56) | center: manaGain, right: manaGain |
| Initiate (HeroTypeBlobBlue.java:63) | left: mana, center: mana, top: mana, bottom: mana, right: mana |
| Cultist (HeroTypeBlobBlue.java:70) | left: mana, center: mana, top: selfHeal, bottom: selfHeal, right: mana, far: mana |
| Caldera (HeroTypeBlobBlue.java:90) | center: mana, top: manaGain, bottom: manaGain, right: mana |
| Evoker (HeroTypeBlobBlue.java:99) | left: mana, center: mana, right: mana |
| Glacia (HeroTypeBlobBlue.java:106) | left: weaken, center: mana, top: manaGain, bottom: manaGain, right: mana, far: mana |
| Jester (HeroTypeBlobBlue.java:115) | left: mana, top: mana, bottom: mana |
| Sparky (HeroTypeBlobBlue.java:124) | left: manaGain, center: mana, top: charged, bottom: charged, right: mana |
| Myco (HeroTypeBlobBlue.java:138) | left: mana, center: mana, right: mana, far: revive, Character passive changes the face layout |
| Seer (HeroTypeBlobBlue.java:150) | left: mana, top: mana, bottom: mana |
| Fiend (HeroTypeBlobBlue.java:157) | left: mana, center: mana, top: selfHeal, bottom: selfHeal, right: mana |
| Artificer (HeroTypeBlobBlue.java:170) | left: selfHeal, center: charged, top: mana, bottom: mana, far: heal |
| Weaver (HeroTypeBlobBlue.java:177) | left: mana, charged, center: mana, top: mana, bottom: mana |
| Sorcerer (HeroTypeBlobBlue.java:184) | left: mana, top: mana, bottom: mana |
| Chronos (HeroTypeBlobBlue.java:196) | top: mana, bottom: mana |
| Warlock (HeroTypeBlobBlue.java:203) | left: mana, center: selfHeal, top: mana, bottom: mana |
| Ace (HeroTypeBlobBlue.java:210) | left: mana, center: mana, top: mana, bottom: mana, right: mana |
| Ghast (HeroTypeBlobBlue.java:217) | left: mana, death, center: mana, top: weaken, bottom: weaken, right: mana |
| Wizard (HeroTypeBlobBlue.java:237) | left: permaBoost, center: mana, top: manaGain, bottom: manaGain, right: manaGain, far: manaGain |
| Primrose (HeroTypeBlobGreen.java:69) | center: heal, groooooowth, right: grant |
| Spade (HeroTypeBlobGreen.java:80) | left: revive, center: revive, top: revive, bottom: revive, right: revive, far: revive |
| Pockets (HeroTypeBlobGreen.java:85) | left: fierce, center: inflictExert, bottom: heal, right: selfHeal |
| Presence (HeroTypeBlobGreen.java:94) | left: grant, deathwish, center: grant, top: grant, selfHeal, bottom: grant, selfCleanse, right: grant, far: grant |
| Spine (HeroTypeBlobGreen.java:99) | left: heal, center: heal |
| Granite (HeroTypeBlobGreen.java:104) | left: undying |
| Statue (HeroTypeBlobGreen.java:108) | No pip allocation reaches the target without changing fixed effects or the layout. |
| Mimic (HeroTypeBlobGreen.java:110) | Character passive changes the face layout |
| Sphere (HeroTypeBlobGreen.java:119) | No pip allocation reaches the target without changing fixed effects or the layout. |
| Vessel (HeroTypeBlobGreen.java:176) | left: heal, top: death, bottom: death |
| Jumble (HeroTypeBlobGreen.java:181) | right: heal, far: heal, Character passive changes the face layout |
| Dice (HeroTypeBlobGreen.java:186) | right: heal, far: heal, Character passive changes the face layout |
| Robot (HeroTypeBlobGreen.java:191) | left: rescue, top: inflictSingleUse, bottom: heal, boost, right: ranged |
| Twin (HeroTypeBlobGreen.java:198) | left: selfHeal, center: selfHeal |
| Squire (HeroTypeBlobGrey.java:34) | top: redirect, bottom: redirect |
| Alloy (HeroTypeBlobGrey.java:40) | bottom: healAndShield |
| Wallop (HeroTypeBlobGrey.java:51) | left: undying |
| Cleric (HeroTypeBlobGrey.java:75) | left: healAndShield, top: mana, bottom: mana |
| Pilgrim (HeroTypeBlobGrey.java:86) | center: undying, top: grant, bottom: grant |
| Monk (HeroTypeBlobGrey.java:89) | top: redirect, bottom: redirect |
| Keeper (HeroTypeBlobGrey.java:102) | right: grant, selfHeal |
| Paladin (HeroTypeBlobGrey.java:108) | top: healAndShield, bottom: healAndShield |
| Prince (HeroTypeBlobGrey.java:114) | top: healAndShield, bottom: healAndShield |
| Poet (HeroTypeBlobGrey.java:140) | left: mana, top: charged, bottom: charged |
| Valkyrie (HeroTypeBlobGrey.java:148) | left: deathwish, center: rescue, top: undying, bottom: undying, right: revive, far: revive |
| Stoic (HeroTypeBlobGrey.java:152) | center: redirect, right: redirect, far: redirect |
| Thief (HeroTypeBlobOrange.java:31) | left: ranged |
| Lost (HeroTypeBlobOrange.java:35) | left: ranged |
| Dabble (HeroTypeBlobOrange.java:40) | left: heal, top: mana, bottom: mana |
| Dabbler (HeroTypeBlobOrange.java:53) | top: mana, bottom: heal |
| Ranger (HeroTypeBlobOrange.java:67) | left: ranged, center: ranged, top: ranged, bottom: ranged, right: ranged |
| Trapper (HeroTypeBlobOrange.java:77) | left: kill, ranged |
| Spellblade (HeroTypeBlobOrange.java:80) | top: manaGain, bottom: manaGain, right: mana, far: mana, Character passive changes the face layout |
| Assassin (HeroTypeBlobOrange.java:121) | top: ranged, bottom: ranged |
| Sharpshot (HeroTypeBlobOrange.java:136) | left: kill, ranged, center: ranged, top: ranged, bottom: ranged, right: ranged |
| Venom (HeroTypeBlobOrange.java:140) | left: plague, center: heal, top: ranged, bottom: ranged |
| Roulette (HeroTypeBlobOrange.java:143) | left: death |
| Dabblest (HeroTypeBlobOrange.java:149) | left: mana, far: heal |
| Healer (HeroTypeBlobRed.java:26) | left: mana, center: mana, top: heal, bottom: heal, right: heal, far: heal |
| Gardener (HeroTypeBlobRed.java:33) | left: mana, center: heal, groooooowth, top: heal, bottom: heal, right: heal, manaGain |
| Acolyte (HeroTypeBlobRed.java:45) | left: heal, vitality, center: mana, top: heal, bottom: heal, right: mana, far: mana |
| Mystic (HeroTypeBlobRed.java:52) | left: healAndShield, manaGain, center: heal, manaGain, top: heal, manaGain, bottom: heal, manaGain, right: mana |
| Splint (HeroTypeBlobRed.java:59) | left: mana, center: mana, top: heal, bottom: heal, right: mana |
| Druid (HeroTypeBlobRed.java:67) | top: mana, bottom: mana, right: heal |
| Herbalist (HeroTypeBlobRed.java:79) | left: mana, center: mana, top: heal, regen, bottom: heal, regen, far: grant |
| Medic (HeroTypeBlobRed.java:92) | left: heal, regen, center: mana, top: heal, bottom: heal |
| Priestess (HeroTypeBlobRed.java:99) | left: heal, vitality, center: heal, vitality, top: heal, manaGain, bottom: heal, manaGain, right: heal, far: heal |
| Vampire (HeroTypeBlobRed.java:111) | left: mana, center: mana, top: selfHeal, bottom: selfHeal, right: heal |
| Enchanter (HeroTypeBlobRed.java:118) | left: healAndShield, manaGain, center: grant, top: grant, selfHeal, bottom: grant, selfHeal, right: grant, selfHeal, far: grant, selfHeal, Character passive changes the face layout |
| Disciple (HeroTypeBlobRed.java:125) | left: heal, center: heal, top: mana, bottom: mana, right: revive |
| Fey (HeroTypeBlobRed.java:132) | left: weaken, center: weaken, top: heal, manaGain, bottom: heal, manaGain, right: heal, boost, far: heal, boost |
| Doctor (HeroTypeBlobRed.java:145) | left: Targets allies and enemies, center: heal, manaGain, top: heal, regen, bottom: heal, regen, right: heal, manaGain |
| Forsaken (HeroTypeBlobRed.java:154) | left: revive, center: selfHeal, top: heal, bottom: heal, right: selfHeal, far: mana |
| Prophet (HeroTypeBlobRed.java:166) | left: heal, rescue, center: heal, vitality, top: heal, manaGain, bottom: heal, manaGain, right: heal, vitality |
| Shaman (HeroTypeBlobRed.java:173) | left: heal, vitality, center: heal, right: heal, manaGain |
| Witch (HeroTypeBlobRed.java:182) | left: mana, center: heal, top: heal, boost, bottom: weaken, right: heal |
| Wraith (HeroTypeBlobRed.java:189) | left: selfHeal, center: grant, selfHeal, top: mana, bottom: mana |
| Surgeon (HeroTypeBlobRed.java:201) | left: heal, manaGain, center: heal, manaGain, top: healAndShield, bottom: healAndShield, right: heal, far: heal |
| Fate (HeroTypeBlobRed.java:208) | left: healAndShield, manaGain, center: healAndShield, manaGain, top: mana, bottom: mana |
| Hoarder (HeroTypeBlobYellow.java:36) | left: guilt, far: death |
| Berserker (HeroTypeBlobYellow.java:43) | left: deathwish |
| Collector (HeroTypeBlobYellow.java:56) | left: deathwish |
| Barbarian (HeroTypeBlobYellow.java:87) | left: death |
| Curator (HeroTypeBlobYellow.java:99) | top: charged, bottom: manaGain |
| Eccentric (HeroTypeBlobYellow.java:110) | far: descend |
