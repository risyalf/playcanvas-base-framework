"use strict";
class TransformMovement extends Movement {
    constructor(targetEntity) {
        super(targetEntity);
        // Siapkan 1 variabel penampung agar bebas Garbage Collector 
        this.moveOffset = new pc.Vec3();
        this.currentVelocity = new pc.Vec3();
        this.acceleration = 4;
        this.deceleration = 8;
    }
    /**
     * Menggerakkan entity secara langsung (Non-Fisika)
     * @param direction Arah dan kecepatan gerak (Direction * Speed)
     * @param dt Delta time dari update (waktu antar frame dalam detik)
     */
    doMove(direction, dt = 0.016) {
        const isMoving = direction.lengthSq() > 0;
        const rate = isMoving ? this.acceleration : this.deceleration;
        const factor = pc.math.clamp(rate * dt, 0, 1);
        this.currentVelocity.lerp(this.currentVelocity, direction, factor);
        if (!isMoving && this.currentVelocity.lengthSq() < 0.0001) {
            this.currentVelocity.set(0, 0, 0);
            return;
        }
        // 1. Hitung jarak geser frame ini: Direction * dt
        this.moveOffset.copy(this.currentVelocity).mulScalar(dt);
        // 2. Geser posisi entity di dunia 3D!
        this.entity.translate(this.moveOffset);
    }
}
