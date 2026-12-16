// Shared shapes for the data files. Upgrades, skills, laws and challenge rewards all describe
// what they do with the same Effect list, so one function (core/effects.ts) can add them up.

export type Effect =
  | { k: 'gen'; gen: number; mult: number }               // one generator ×mult
  | { k: 'syn'; to: number; from: number; pct: number }   // `to` gains pct% per `from` owned
  | { k: 'global'; pct: number }                          // all production +pct% (additive within the group)
  | { k: 'globalMult'; mult: number }                     // all production ×mult
  | { k: 'click'; mult: number }                          // click value ×mult
  | { k: 'clickDps'; pct: number }                        // each click also gives pct% of production per second
  | { k: 'catalog'; pct: number }                         // each achievement's bonus +pct% stronger
  | { k: 'cometFreq'; pct: number }                       // comets arrive pct% sooner
  | { k: 'cometDur'; pct: number }                        // comet buffs last pct% longer
  | { k: 'cometPower'; pct: number }                      // comet rewards pct% bigger
  | { k: 'costDiscount'; pct: number }                    // generators pct% cheaper
  | { k: 'upgradeDiscount'; pct: number }                 // upgrades pct% cheaper
  | { k: 'offlineRate'; pct: number }                     // offline earnings rate +pct points
  | { k: 'offlineCap'; hours: number }                    // offline cap +hours
  | { k: 'leechPay'; pct: number }                        // popped leeches pay back pct% more
  | { k: 'startDust'; amount: number }                    // each run starts with this much dust
  | { k: 'keepGens'; count: number }                      // keep this many of each generator on collapse
  | { k: 'coreGain'; pct: number }                        // cores from collapsing +pct%
  | { k: 'mana'; pct: number }                            // solar flare magnetism +pct% max and regen
  | { k: 'garden'; pct: number }                          // garden plants grow pct% faster
  | { k: 'market'; slots: number };                       // +slots market storage per Comet Net

export type Cond =
  | { k: 'owned'; gen: number; n: number }
  | { k: 'ownedBoth'; a: number; b: number; n: number }
  | { k: 'earned'; amount: number }        // this run
  | { k: 'clicks'; n: number }             // this run
  | { k: 'clickEarned'; amount: number }   // this run
  | { k: 'ach'; n: number }
  | { k: 'comets'; n: number }             // all time
  | { k: 'leeches'; n: number };           // all time

export interface UpgradeDef {
  id: string;
  name: string;
  desc: string;
  cost: number;
  group: 'gen' | 'syn' | 'global' | 'click' | 'catalog' | 'comet' | 'leech';
  icon: string;
  unlock: Cond[];
  effects: Effect[];
}
