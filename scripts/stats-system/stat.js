"use strict";
class Stat {
    constructor(baseValue = 0) {
        this.modifiers = [];
        this.baseValue = baseValue;
    }
    get value() {
        let additional = 0;
        let multiplier = 1;
        for (const mod of this.modifiers) {
            if (mod.type === ModifierType.ADDITIONAL) {
                additional += mod.value;
            }
            else if (mod.type === ModifierType.MULTIPLIER) {
                multiplier += mod.value;
            }
        }
        return (this.baseValue + additional) * multiplier;
    }
    addModifier(modifier) {
        this.modifiers.push(modifier);
    }
    removeModifier(modifier) {
        const index = this.modifiers.indexOf(modifier);
        if (index >= 0) {
            this.modifiers.
                splice(index, 1);
        }
    }
}
class MoveSpeed extends Stat {
    constructor(baseValue = 0) {
        super(baseValue);
    }
}
