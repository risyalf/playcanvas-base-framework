"use strict";
class PhysicsMovement extends Movement {
    constructor(targetEntity) {
        super(targetEntity);
        this.targetVelocity = new pc.Vec3();
        if (this.entity.rigidbody) {
            // Mencegah entity terjungkal/terguling saat menabrak obstacle
            this.entity.rigidbody.angularFactor = pc.Vec3.ZERO;
        }
    }
    doMove(direction) {
        const rb = this.entity.rigidbody;
        if (!rb)
            return;
        const currentY = rb.linearVelocity.y;
        this.targetVelocity.set(direction.x, currentY, direction.z);
        rb.linearVelocity = this.targetVelocity;
    }
}
