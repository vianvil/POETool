/* Campaign data for Path of Exile 1. `npc` is who hands out the reward, in act `npcAct` (default: the quest's act). `zones` are matched against "You have entered …" lines in the
   game log, so the guide can tell you which objective belongs to the zone you just walked into. */
window.LEDGER_DATA = (function () {
  var ACTS = [
    { n: 1, town: "Lioneye's Watch", items: [
      { id: "a1-dweller", t: "The Dweller of the Deep", npc: "Tarkleigh", r: "+1 passive point", pp: 1,
        zones: ["The Flooded Depths"], tip: "Kill the Deep Dweller at the end of The Flooded Depths (off The Submerged Passage)." },
      { id: "a1-mariner", t: "The Marooned Mariner", npc: "Bestel", r: "+1 passive point", pp: 1,
        zones: ["The Ship Graveyard Cave", "The Ship Graveyard"], tip: "Take the Allflame in The Ship Graveyard Cave, then kill Captain Fairgraves in The Ship Graveyard." },
      { id: "a1-boss", t: "Defeat Merveil, then go on to Act 2", ms: 1,
        zones: ["The Cavern of Anger"], tip: "Merveil waits at the end of The Cavern of Anger." } ] },
    { n: 2, town: "The Forest Encampment", items: [
      { id: "a2-sacred", t: "Through Sacred Ground", npc: "Yeena", r: "+1 passive point, +2 respec points", pp: 1,
        zones: ["The Crypt Level 1", "The Crypt Level 2"], tip: "Take the Golden Hand from the altar in The Crypt Level 2 (reached from The Fellshrine Ruins)." },
      { id: "a2-way", t: "The Way Forward", npc: "Bestel", npcAct: 1, r: "+1 passive point", pp: 1,
        zones: ["The Western Forest"], tip: "Kill Captain Arteri in The Western Forest and use the Thaumetic Emblem on the blockade. The reward is with Bestel back in Act 1." },
      { id: "a2-bandits", t: "Slay All the Bandits", npc: "Eramir", bandit: 1,
        zones: ["The Broken Bridge", "The Western Forest", "The Wetlands"], tip: "Kraityn is in The Broken Bridge, Alira in The Western Forest, Oak in The Wetlands. Decide before you meet the first one." },
      { id: "a2-boss", t: "Defeat the Vaal Oversoul, then go on to Act 3", ms: 1,
        zones: ["The Ancient Pyramid"], tip: "The Vaal Oversoul is at the top of The Ancient Pyramid." } ] },
    { n: 3, town: "The Sarn Encampment", items: [
      { id: "a3-victaro", t: "Victario's Secrets", npc: "Hargan", r: "+1 passive point, +2 respec points", pp: 1,
        zones: ["The Sewers"], tip: "Pick up the three Platinum Busts scattered through The Sewers." },
      { id: "a3-pets", t: "Piety's Pets", npc: "Grigor", r: "+1 passive point", pp: 1,
        zones: ["The Lunaris Temple Level 2"], tip: "Defeat Piety in The Lunaris Temple Level 2." },
      { id: "a3-boss", t: "Defeat Dominus, then go on to Act 4", ms: 1,
        zones: ["The Upper Sceptre of God"], tip: "Dominus is at the top of The Upper Sceptre of God." } ] },
    { n: 4, town: "Highgate", items: [
      { id: "a4-spirit", t: "An Indomitable Spirit", npc: "Tasuni", r: "+1 passive point, +2 respec points", pp: 1,
        zones: ["The Mines Level 2"], tip: "Free Deshret's spirit in The Mines Level 2." },
      { id: "a4-boss", t: "Defeat Malachai, then go on to Act 5", ms: 1,
        zones: ["The Harvest", "The Black Core"], tip: "Malachai waits in The Black Core, past The Harvest." } ] },
    { n: 5, town: "Overseer's Tower", items: [
      { id: "a5-science", t: "In Service to Science", npc: "Vilenta", r: "+1 passive point", pp: 1,
        zones: ["The Ossuary"], tip: "Find the Miasmeter in The Ossuary." },
      { id: "a5-torments", t: "Kitava's Torments", npc: "Lani", r: "+1 passive point, +2 respec points", pp: 1,
        zones: ["The Reliquary"], tip: "Collect the three torments in The Reliquary." },
      { id: "a5-boss", t: "Defeat Kitava (resistances drop by 30%)", ms: 1, pen: 30,
        zones: ["The Cathedral Rooftop"], tip: "Kitava is on The Cathedral Rooftop. After this fight your resistances drop by 30%." } ] },
    { n: 6, town: "Lioneye's Watch", items: [
      { id: "a6-war", t: "The Father of War", npc: "Tarkleigh", r: "+1 passive point", pp: 1,
        zones: ["The Karui Fortress"], tip: "Kill Tukohama in The Karui Fortress." },
      { id: "a6-cloven", t: "The Cloven One", npc: "Bestel", r: "+1 passive point", pp: 1,
        zones: ["Prisoner's Gate", "The Prisoner's Gate"], tip: "Kill Abberath in The Prisoner's Gate." },
      { id: "a6-puppet", t: "The Puppet Mistress", npc: "Tarkleigh", r: "+1 passive point", pp: 1,
        zones: ["The Wetlands"], tip: "Kill Ryslatha in The Wetlands." },
      { id: "a6-boss", t: "Finish Act 6, then go on to Act 7", ms: 1,
        zones: ["The Brine King's Reef"], tip: "The Brine King ends Act 6." } ] },
    { n: 7, town: "The Bridge Encampment", items: [
      { id: "a7-faces", t: "The Master of a Million Faces", npc: "Eramir", r: "+1 passive point", pp: 1,
        zones: ["The Ashen Fields"], tip: "Kill Ralakesh in The Ashen Fields." },
      { id: "a7-despair", t: "Queen of Despair", npc: "Eramir", r: "+1 passive point", pp: 1,
        zones: ["The Dread Thicket"], tip: "Kill Gruthkul in The Dread Thicket." },
      { id: "a7-star", t: "Kishara's Star", npc: "Weylam", r: "+1 passive point, +2 respec points", pp: 1,
        zones: ["The Causeway"], tip: "Open Kishara's lockbox in The Causeway and take the star." },
      { id: "a7-boss", t: "Finish Act 7, then go on to Act 8", ms: 1,
        zones: ["The Temple of Decay Level 2"], tip: "Arakaali ends Act 7." } ] },
    { n: 8, town: "The Sarn Encampment", items: [
      { id: "a8-love", t: "Love Is Dead", npc: "Clarissa", r: "+1 passive point, +2 respec points", pp: 1,
        zones: ["The Quay"], tip: "Find the Ankh of Eternity in The Quay." },
      { id: "a8-gemling", t: "The Gemling Legion", npc: "Maramoa", r: "+1 passive point", pp: 1,
        zones: ["The Grain Gate"], tip: "Kill the Gemling Legion in The Grain Gate." },
      { id: "a8-reflection", t: "Reflection of Terror", npc: "Sin", r: "+1 passive point", pp: 1,
        zones: ["The High Gardens"], tip: "Kill Yugul in The High Gardens." },
      { id: "a8-boss", t: "Finish Act 8, then go on to Act 9", ms: 1,
        zones: ["The Harbour Bridge"], tip: "Solaris and Lunaris end Act 8." } ] },
    { n: 9, town: "Highgate", items: [
      { id: "a9-sands", t: "Queen of the Sands", npc: "Irasha", r: "+1 passive point", pp: 1,
        zones: ["The Oasis"], tip: "Kill Shakari in The Oasis." },
      { id: "a9-highgate", t: "The Ruler of Highgate", npc: "Tasuni or Irasha", npcs: ["Tasuni", "Irasha"], r: "+1 passive point", pp: 1,
        zones: ["The Quarry"], tip: "Kill Garukhan in The Quarry." },
      { id: "a9-boss", t: "Finish Act 9, then go on to Act 10", ms: 1,
        zones: ["The Black Heart"], tip: "The Depraved Trinity ends Act 9." } ] },
    { n: 10, town: "Oriath Docks", items: [
      { id: "a10-vengeance", t: "Vilenta's Vengeance", npc: "Lani", r: "+1 passive point", pp: 1,
        zones: ["The Control Blocks"], tip: "Kill Vilenta in The Control Blocks." },
      { id: "a10-hunger", t: "An End to Hunger", npc: "Lani", r: "+2 passive points", pp: 2,
        zones: ["The Feeding Trough"], tip: "Kill Kitava in The Feeding Trough, then talk to Lani for 2 points." },
      { id: "a10-boss", t: "Defeat Kitava (resistances drop to −60% in total)", ms: 1, pen: 60,
        zones: ["The Feeding Trough"], tip: "After this fight your resistances are −60% in total. Cap them before mapping." } ] }
  ];

  /* Every area of each act, in roughly the order you reach them, including side areas the in-game world map hides
     until you find them. Flags: t town, s side area (optional), r Labyrinth trial, b act boss. */
  var Z = function (s) { return s.split("; ").map(function (x) { var m = /^(.*?)(?: \[([a-z]+)\])?$/.exec(x); return { n: m[1], f: m[2] || "" }; }); };
  var AREAS = {
    1: Z("Lioneye's Watch [t]; The Twilight Strand; The Coast; The Tidal Island [s]; The Mud Flats; The Fetid Pool [s]; The Submerged Passage; The Flooded Depths [s]; The Ledge; The Climb; The Lower Prison [r]; The Upper Prison; Prisoner's Gate; The Ship Graveyard; The Ship Graveyard Cave [s]; The Cavern of Wrath; The Cavern of Anger [b]"),
    2: Z("The Southern Forest; The Forest Encampment [t]; The Old Fields; The Den [s]; The Crossroads; The Chamber of Sins Level 1; The Chamber of Sins Level 2 [r]; The Broken Bridge; The Fellshrine Ruins; The Crypt Level 1 [r]; The Crypt Level 2; The Riverways; The Western Forest; The Weaver's Chambers [s]; The Wetlands; The Vaal Ruins; The Northern Forest; The Caverns; The Ancient Pyramid [b]"),
    3: Z("The City of Sarn; The Sarn Encampment [t]; The Slums; The Crematorium [r]; The Sewers; The Marketplace; The Catacombs [rs]; The Battlefront; The Docks [s]; The Solaris Temple Level 1; The Solaris Temple Level 2; The Ebony Barracks; The Lunaris Temple Level 1; The Lunaris Temple Level 2; The Imperial Gardens [r]; The Library [s]; The Archives [s]; The Sceptre of God; The Upper Sceptre of God [b]"),
    4: Z("The Aqueduct; Highgate [t]; The Dried Lake [s]; The Mines Level 1; The Mines Level 2; The Crystal Veins; Kaom's Dream; Kaom's Stronghold; Daresso's Dream; The Grand Arena; The Belly of the Beast Level 1; The Belly of the Beast Level 2; The Harvest; The Black Core [b]; The Ascent"),
    5: Z("The Slave Pens; Overseer's Tower [t]; The Control Blocks; Oriath Square; The Templar Courts; The Chamber of Innocence; The Torched Courts; The Ruined Square; The Ossuary [s]; The Reliquary [s]; The Cathedral Rooftop [b]"),
    6: Z("Lioneye's Watch [t]; The Twilight Strand; The Coast; The Tidal Island [s]; The Mud Flats; The Karui Fortress; The Ridge; The Lower Prison; Shavronne's Tower; Prisoner's Gate; The Western Forest; The Riverways; The Wetlands; The Southern Forest; The Cavern of Anger; The Beacon; The Brine King's Reef [b]"),
    7: Z("The Broken Bridge; The Bridge Encampment [t]; The Crossroads; The Fellshrine Ruins; The Crypt; The Chamber of Sins Level 1; Maligaro's Sanctum; The Chamber of Sins Level 2; The Den; The Ashen Fields; The Northern Forest; The Dread Thicket [s]; The Causeway; The Vaal City; The Temple of Decay Level 1; The Temple of Decay Level 2 [b]"),
    8: Z("The Sarn Ramparts; The Sarn Encampment [t]; The Toxic Conduits; Doedre's Cesspool; The Grand Promenade; The Bath House; The High Gardens [s]; The Lunaris Concourse; The Lunaris Temple Level 1; The Lunaris Temple Level 2; The Quay; The Grain Gate; The Imperial Fields; The Solaris Concourse; The Solaris Temple Level 1; The Solaris Temple Level 2; The Harbour Bridge [b]"),
    9: Z("The Blood Aqueduct; Highgate [t]; The Descent; The Vastiri Desert; The Oasis [s]; The Foothills; The Boiling Lake; The Tunnel; The Quarry; The Refinery; The Belly of the Beast; The Rotting Core; The Black Heart [b]"),
    10: Z("Oriath Docks [t]; The Cathedral Rooftop; The Ravaged Square; The Torched Courts; The Desecrated Chambers; The Canals; The Feeding Trough [b]; The Control Blocks [s]; The Reliquary [s]; The Ossuary [s]")
  };
  var BANDITS = [
    ["", "Not chosen yet"],
    ["kraityn", "Kraityn: 8% increased movement speed"],
    ["alira", "Alira: +15% to all elemental resistances"],
    ["oak", "Oak: +40 to maximum life"],
    ["kill", "Kill all: +1 passive point"]
  ];
  var SLOTS = [
    ["wep", "Main hand"], ["off", "Off hand"], ["hel", "Helmet"], ["bod", "Body armour"],
    ["glo", "Gloves"], ["boo", "Boots"], ["bel", "Belt"], ["amu", "Amulet"],
    ["r1", "Ring, left"], ["r2", "Ring, right"], ["lf", "Life flask"], ["uf", "Utility flasks"]
  ];
  var RARITY = [["normal", "Normal"], ["magic", "Magic"], ["rare", "Rare"], ["unique", "Unique"]];
  var STATUS = [["ok", "Fine for now"], ["need", "Replace soon"], ["done", "Final"]];
  return { ACTS: ACTS, AREAS: AREAS, BANDITS: BANDITS, SLOTS: SLOTS, RARITY: RARITY, STATUS: STATUS };
})();
