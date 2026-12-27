/* family-shared config/economy.js - WRITTEN BY tools/economy.py from config/economy.json, do not edit by hand.
   Every Cutesy Town job pay, the daily fun limit and every shop price. The database rule builder reads the same
   economy.json, so the page and the rules always use the same numbers. Called by: cutesy-town js/core.js (loaded
   before it in index.html; the Node checks require it). */
(function (G) {
  'use strict';
  var E = {
    "about": "Cutesy Town credits: every job pay, the daily fun limit and every shop price, in ONE place. Read by the town page (through config/economy.js, written from this file by tools/economy.py) and by the database rule builder (cutesy_town rules_* build_merged.py). Mike's pay rules: fun jobs share a limit of daily_fun_cap a day; the stamps in extra_stamps (learning, and the job she picks) pay outside it. Changing a number here changes the page; the live rules change only when the rule builder's output is published.",
    "daily_fun_cap": 5,
    "extra_stamps": [
      "p",
      "w",
      "h",
      "m"
    ],
    "jobs": {
      "robber": {
        "stamp": "r",
        "pay": 1
      },
      "suitcase": {
        "stamp": "s",
        "pay": 2
      },
      "luggage": {
        "stamp": "k",
        "pay": 5
      },
      "townplay": {
        "stamp": "g",
        "pay": 1
      },
      "clothes": {
        "stamp": "l",
        "pay": 2
      },
      "food": {
        "stamp": "f",
        "pay": 2
      },
      "sayit1": {
        "stamp": "p",
        "pay": 2
      },
      "shift": {
        "stamp": "w",
        "pay": 3
      },
      "kschool": {
        "stamp": "h",
        "pay": 2
      },
      "musicpractice": {
        "stamp": "m",
        "pay": 2
      },
      "snowman": {
        "pay": 0
      },
      "litter": {
        "pay": 2
      }
    },
    "shop": {
      "gala": {
        "price": 15,
        "keep": true
      },
      "arctic": {
        "price": 18,
        "keep": true
      },
      "rocker": {
        "price": 20,
        "keep": true
      },
      "cookie": {
        "price": 1,
        "keep": false
      },
      "berries": {
        "price": 2,
        "keep": false
      },
      "cake": {
        "price": 3,
        "keep": false
      }
    }
  };
  G.FAMILY_ECONOMY = E;
  if (typeof module !== 'undefined' && module.exports) module.exports = E;
})(typeof globalThis !== 'undefined' ? globalThis : this);
