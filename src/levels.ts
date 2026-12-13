// Tracks the student's help level and how close they are to the next one.
// In auto mode, fixing errors without asking for extra help moves you up a level.

export type Level = 1 | 2 | 3;

export interface Store {
  get<T>(key: string, fallback: T): T;
  update(key: string, value: unknown): Thenable<void> | Promise<void>;
}

export interface LevelState {
  level: Level;
  progress: number;
  needed: number;
  auto: boolean;
  totalFixed: number;
}

export class Levels {
  constructor(
    private store: Store,
    private getSetting: () => { helpLevel: string; levelUpAfter: number },
  ) {}

  state(): LevelState {
    const s = this.getSetting();
    const auto = s.helpLevel === 'auto';
    const level = auto ? (this.store.get<number>('decode.level', 1) as Level) : (Number(s.helpLevel) as Level);
    return {
      level,
      progress: this.store.get<number>('decode.progress', 0),
      needed: s.levelUpAfter,
      auto,
      totalFixed: this.store.get<number>('decode.totalFixed', 0),
    };
  }

  /**
   * Call when an error disappears. Returns the new level if the student just levelled up.
   * Fixes where the student asked for extra help still count toward their total, but not toward levelling up.
   */
  async recordFix(neededExtraHelp: boolean): Promise<Level | null> {
    const st = this.state();
    await this.store.update('decode.totalFixed', st.totalFixed + 1);
    if (!st.auto || neededExtraHelp || st.level === 3) return null;
    const progress = st.progress + 1;
    if (progress >= st.needed) {
      const next = (st.level + 1) as Level;
      await this.store.update('decode.level', next);
      await this.store.update('decode.progress', 0);
      return next;
    }
    await this.store.update('decode.progress', progress);
    return null;
  }

  async setLevel(level: Level) {
    await this.store.update('decode.level', level);
    await this.store.update('decode.progress', 0);
  }

  async reset() {
    await this.store.update('decode.level', 1);
    await this.store.update('decode.progress', 0);
    await this.store.update('decode.totalFixed', 0);
  }
}
