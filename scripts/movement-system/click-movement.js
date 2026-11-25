"use strict";
class ClickMovement extends Movement {
    constructor(targetEntity) {
        super(targetEntity);
        this.targetPosition = new pc.Vec3();
        this.hasTarget = false;
        this.isMoving = false;
        this.stoppingDistance = 0.05; // Lebih presisi saat klik jarak dekat
        this.rotateTowardsTarget = true;
        this.turnSpeed = 15;
        this.speed = 5;
        this.modelRotationOffset = 0;
        // Scratch vector dan quaternion agar bebas Garbage Collection setiap frame
        this.nextPosition = new pc.Vec3();
        this.moveDirection = new pc.Vec3();
        this.targetRotation = new pc.Quat();
        this.currentRotation = new pc.Quat();
    }
    /**
     * Mengatur posisi target tujuan baru
     * @param target Titik tujuan di dunia 3D (pc.Vec3)
     */
    setTarget(target) {
        this.targetPosition.copy(target);
        // Samakan Y dengan posisi entity agar tidak terbang/menembus tanah
        this.targetPosition.y = this.entity.getPosition().y;
        this.hasTarget = true;
    }
    /**
     * Menghentikan pergerakan seketika
     */
    stop() {
        this.hasTarget = false;
        this.isMoving = false;
        if (this.entity.rigidbody) {
            this.entity.rigidbody.linearVelocity = pc.Vec3.ZERO;
        }
    }
    /**
     * Menggerakkan karakter menuju target menggunakan MoveToward
     * @param targetOrVelocity Titik tujuan (pc.Vec3) atau arah/kecepatan
     * @param dt Delta time per frame
     */
    doMove(targetOrVelocity, dt = 0.016) {
        // Jika parameter target diberikan dan berbeda dari target saat ini
        if (targetOrVelocity && targetOrVelocity.lengthSq() > 0) {
            if (this.targetPosition.distance(targetOrVelocity) > 0.01) {
                this.setTarget(targetOrVelocity);
            }
        }
        if (!this.hasTarget) {
            this.isMoving = false;
            return;
        }
        const currentPos = this.entity.getPosition();
        // 1. Periksa jarak horizontal (XZ) ke target
        const dx = currentPos.x - this.targetPosition.x;
        const dz = currentPos.z - this.targetPosition.z;
        const distSq = dx * dx + dz * dz;
        if (distSq <= this.stoppingDistance * this.stoppingDistance) {
            this.stop();
            return;
        }
        this.isMoving = true;
        // 2. Putar karakter menghadap ke arah target dengan modelRotationOffset yang benar
        if (this.rotateTowardsTarget) {
            this.moveDirection.sub2(this.targetPosition, currentPos);
            this.moveDirection.y = 0;
            if (this.moveDirection.lengthSq() > 0.0001) {
                this.moveDirection.normalize();
                // Menghitung sudut hadap (-x, -z) sesuai koordinat PlayCanvas + offset model
                const offset = this.modelRotationOffset || 0;
                const targetAngle = Math.atan2(-this.moveDirection.x, -this.moveDirection.z) * pc.math.RAD_TO_DEG + offset;
                this.targetRotation.setFromEulerAngles(0, targetAngle, 0);
                const rotFactor = pc.math.clamp(this.turnSpeed * dt, 0, 1);
                this.currentRotation.copy(this.entity.getRotation());
                this.currentRotation.slerp(this.currentRotation, this.targetRotation, rotFactor);
                this.entity.setRotation(this.currentRotation);
            }
        }
        // 3. Hitung perpindahan posisi menggunakan MoveToward.move
        const maxDelta = this.speed * dt;
        MoveToward.move(currentPos, this.targetPosition, maxDelta, this.nextPosition);
        // Ketinggian Y dipertahankan dari posisi awal entity
        this.nextPosition.y = currentPos.y;
        // 4. Update posisi ke Entity / Rigidbody
        if (this.entity.rigidbody) {
            this.entity.rigidbody.teleport(this.nextPosition);
        }
        else {
            this.entity.setPosition(this.nextPosition);
        }
    }
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiY2xpY2stbW92ZW1lbnQuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi9zcmMvbW92ZW1lbnQtc3lzdGVtL2NsaWNrLW1vdmVtZW50LnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7QUFBQSxNQUFNLGFBQWMsU0FBUSxRQUFRO0lBZ0JoQyxZQUFZLFlBQXVCO1FBQy9CLEtBQUssQ0FBQyxZQUFZLENBQUMsQ0FBQztRQWhCakIsbUJBQWMsR0FBWSxJQUFJLEVBQUUsQ0FBQyxJQUFJLEVBQUUsQ0FBQztRQUN4QyxjQUFTLEdBQVksS0FBSyxDQUFDO1FBQzNCLGFBQVEsR0FBWSxLQUFLLENBQUM7UUFDMUIscUJBQWdCLEdBQVcsSUFBSSxDQUFDLENBQUMsc0NBQXNDO1FBQ3ZFLHdCQUFtQixHQUFZLElBQUksQ0FBQztRQUNwQyxjQUFTLEdBQVcsRUFBRSxDQUFDO1FBQ3ZCLFVBQUssR0FBVyxDQUFDLENBQUM7UUFDbEIsd0JBQW1CLEdBQVcsQ0FBQyxDQUFDO1FBRXZDLDJFQUEyRTtRQUNuRSxpQkFBWSxHQUFZLElBQUksRUFBRSxDQUFDLElBQUksRUFBRSxDQUFDO1FBQ3RDLGtCQUFhLEdBQVksSUFBSSxFQUFFLENBQUMsSUFBSSxFQUFFLENBQUM7UUFDdkMsbUJBQWMsR0FBWSxJQUFJLEVBQUUsQ0FBQyxJQUFJLEVBQUUsQ0FBQztRQUN4QyxvQkFBZSxHQUFZLElBQUksRUFBRSxDQUFDLElBQUksRUFBRSxDQUFDO0lBSWpELENBQUM7SUFFRDs7O09BR0c7SUFDSSxTQUFTLENBQUMsTUFBZTtRQUM1QixJQUFJLENBQUMsY0FBYyxDQUFDLElBQUksQ0FBQyxNQUFNLENBQUMsQ0FBQztRQUNqQyxtRUFBbUU7UUFDbkUsSUFBSSxDQUFDLGNBQWMsQ0FBQyxDQUFDLEdBQUcsSUFBSSxDQUFDLE1BQU0sQ0FBQyxXQUFXLEVBQUUsQ0FBQyxDQUFDLENBQUM7UUFDcEQsSUFBSSxDQUFDLFNBQVMsR0FBRyxJQUFJLENBQUM7SUFDMUIsQ0FBQztJQUVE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QyxLQUFLLENBQUMsSUFBSSxDQUFDLGVBQWUsRUFBRSxJQUFJLENBQUMsY0FBYyxFQUFFLFNBQVMsQ0FBQyxDQUFDO2dCQUNqRixJQUFJLENBQUMsTUFBTSxDQUFDLFdBQVcsQ0FBQyxJQUFJLENBQUMsZUFBZSxDQUFDLENBQUM7WUFDbEQsQ0FBQztRQUNMLENBQUM7UUFFRCwyREFBMkQ7UUFDM0QsTUFBTSxRQUFRLEdBQUcsSUFBSSxDQUFDLEtBQUssR0FBRyxFQUFFLENBQUM7UUFDakMsVUFBVSxDQUFDLElBQUksQ0FBQyxVQUFVLEVBQUUsSUFBSSxDQUFDLGNBQWMsRUFBRSxRQUFRLEVBQUUsSUFBSSxDQUFDLFlBQVksQ0FBQyxDQUFDO1FBRTlFLHFEQUFxRDtRQUNyRCxJQUFJLENBQUMsWUFBWSxDQUFDLENBQUMsR0FBRyxVQUFVLENBQUMsQ0FBQyxDQUFDO1FBRW5DLHlDQUF5QztRQUN6QyxJQUFJLElBQUksQ0FBQyxNQUFNLENBQUMsU0FBUyxFQUFFLENBQUM7WUFDeEIsSUFBSSxDQUFDLE1BQU0sQ0FBQyxTQUFTLENBQUMsUUFBUSxDQUFDLElBQUksQ0FBQyxZQUFZLENBQUMsQ0FBQztRQUN0RCxDQUFDO2FBQU0sQ0FBQztZQUNKLElBQUksQ0FBQyxNQUFNLENBQUMsV0FBVyxDQUFDLElBQUksQ0FBQyxZQUFZLENBQUMsQ0FBQztRQUMvQyxDQUFDO0lBQ0wsQ0FBQztDQUNKIiwic291cmNlc0NvbnRlbnQiOlsiY2xhc3MgQ2xpY2tNb3ZlbWVudCBleHRlbmRzIE1vdmVtZW50IHtcclxuICAgIHB1YmxpYyB0YXJnZXRQb3NpdGlvbjogcGMuVmVjMyA9IG5ldyBwYy5WZWMzKCk7XHJcbiAgICBwdWJsaWMgaGFzVGFyZ2V0OiBib29sZWFuID0gZmFsc2U7XHJcbiAgICBwdWJsaWMgaXNNb3Zpbmc6IGJvb2xlYW4gPSBmYWxzZTtcclxuICAgIHB1YmxpYyBzdG9wcGluZ0Rpc3RhbmNlOiBudW1iZXIgPSAwLjA1OyAvLyBMZWJpaCBwcmVzaXNpIHNhYXQga2xpayBqYXJhayBkZWthdFxyXG4gICAgcHVibGljIHJvdGF0ZVRvd2FyZHNUYXJnZXQ6IGJvb2xlYW4gPSB0cnVlO1xyXG4gICAgcHVibGljIHR1cm5TcGVlZDogbnVtYmVyID0gMTU7XHJcbiAgICBwdWJsaWMgc3BlZWQ6IG51bWJlciA9IDU7XHJcbiAgICBwdWJsaWMgbW9kZWxSb3RhdGlvbk9mZnNldDogbnVtYmVyID0gMDtcclxuXHJcbiAgICAvLyBTY3JhdGNoIHZlY3RvciBkYW4gcXVhdGVybmlvbiBhZ2FyIGJlYmFzIEdhcmJhZ2UgQ29sbGVjdGlvbiBzZXRpYXAgZnJhbWVcclxuICAgIHByaXZhdGUgbmV4dFBvc2l0aW9uOiBwYy5WZWMzID0gbmV3IHBjLlZlYzMoKTtcclxuICAgIHByaXZhdGUgbW92ZURpcmVjdGlvbjogcGMuVmVjMyA9IG5ldyBwYy5WZWMzKCk7XHJcbiAgICBwcml2YXRlIHRhcmdldFJvdGF0aW9uOiBwYy5RdWF0ID0gbmV3IHBjLlF1YXQoKTtcclxuICAgIHByaXZhdGUgY3VycmVudFJvdGF0aW9uOiBwYy5RdWF0ID0gbmV3IHBjLlF1YXQoKTtcclxuXHJcbiAgICBjb25zdHJ1Y3Rvcih0YXJnZXRFbnRpdHk6IHBjLkVudGl0eSkge1xyXG4gICAgICAgIHN1cGVyKHRhcmdldEVudGl0eSk7XHJcbiAgICB9XHJcblxyXG4gICAgLyoqXHJcbiAgICAgKiBNZW5nYXR1ciBwb3Npc2kgdGFyZ2V0IHR1anVhbiBiYXJ1XHJcbiAgICAgKiBAcGFyYW0gdGFyZ2V0IFRpdGlrIHR1anVhbiBkaSBkdW5pYSAzRCAocGMuVmVjMylcclxuICAgICAqL1xyXG4gICAgcHVibGljIHNldFRhcmdldCh0YXJnZXQ6IHBjLlZlYzMpOiB2b2lkIHtcclxuICAgICAgICB0aGlzLnRhcmdldFBvc2l0aW9uLmNvcHkodGFyZ2V0KTtcclxuICAgICAgICAvLyBTYW1ha2FuIFkgZGVuZ2FuIHBvc2lzaSBlbnRpdHkgYWdhciB0aWRhayB0ZXJiYW5nL21lbmVtYnVzIHRhbmFoXHJcbiAgICAgICAgdGhpcy50YXJnZXRQb3NpdGlvbi55ID0gdGhpcy5lbnRpdHkuZ2V0UG9zaXRpb24oKS55O1xyXG4gICAgICAgIHRoaXMuaGFzVGFyZ2V0ID0gdHJ1ZTtcclxuICAgIH1cclxuXHJcbiAgICAvKipcclxuICAgICAqIE1lbmdoZW50aWthbiBwZXJnZXJha2FuIHNla2V0aWthXHJcbiAgICAgKi9cclxuICAgIHB1YmxpYyBzdG9wKCk6IHZvaWQge1xyXG4gICAgICAgIHRoaXMuaGFzVGFyZ2V0ID0gZmFsc2U7XHJcbiAgICAgICAgdGhpcy5pc01vdmluZyA9IGZhbHNlO1xyXG4gICAgICAgIGlmICh0aGlzLmVudGl0eS5yaWdpZGJvZHkpIHtcclxuICAgICAgICAgICAgdGhpcy5lbnRpdHkucmlnaWRib2R5LmxpbmVhclZlbG9jaXR5ID0gcGMuVmVjMy5aRVJPO1xyXG4gICAgICAgIH1cclxuICAgIH1cclxuXHJcbiAgICAvKipcclxuICAgICAqIE1lbmdnZXJha2thbiBrYXJha3RlciBtZW51anUgdGFyZ2V0IG1lbmdndW5ha2FuIE1vdmVUb3dhcmRcclxuICAgICAqIEBwYXJhbSB0YXJnZXRPclZlbG9jaXR5IFRpdGlrIHR1anVhbiAocGMuVmVjMykgYXRhdSBhcmFoL2tlY2VwYXRhblxyXG4gICAgICogQHBhcmFtIGR0IERlbHRhIHRpbWUgcGVyIGZyYW1lXHJcbiAgICAgKi9cclxuICAgIHB1YmxpYyBkb01vdmUodGFyZ2V0T3JWZWxvY2l0eTogcGMuVmVjMywgZHQ6IG51bWJlciA9IDAuMDE2KTogdm9pZCB7XHJcbiAgICAgICAgLy8gSmlrYSBwYXJhbWV0ZXIgdGFyZ2V0IGRpYmVyaWthbiBkYW4gYmVyYmVkYSBkYXJpIHRhcmdldCBzYWF0IGluaVxyXG4gICAgICAgIGlmICh0YXJnZXRPclZlbG9jaXR5ICYmIHRhcmdldE9yVmVsb2NpdHkubGVuZ3RoU3EoKSA+IDApIHtcclxuICAgICAgICAgICAgaWYgKHRoaXMudGFyZ2V0UG9zaXRpb24uZGlzdGFuY2UodGFyZ2V0T3JWZWxvY2l0eSkgPiAwLjAxKSB7XHJcbiAgICAgICAgICAgICAgICB0aGlzLnNldFRhcmdldCh0YXJnZXRPclZlbG9jaXR5KTtcclxuICAgICAgICAgICAgfVxyXG4gICAgICAgIH1cclxuXHJcbiAgICAgICAgaWYgKCF0aGlzLmhhc1RhcmdldCkge1xyXG4gICAgICAgICAgICB0aGlzLmlzTW92aW5nID0gZmFsc2U7XHJcbiAgICAgICAgICAgIHJldHVybjtcclxuICAgICAgICB9XHJcblxyXG4gICAgICAgIGNvbnN0IGN1cnJlbnRQb3MgPSB0aGlzLmVudGl0eS5nZXRQb3NpdGlvbigpO1xyXG5cclxuICAgICAgICAvLyAxLiBQZXJpa3NhIGphcmFrIGhvcml6b250YWwgKFhaKSBrZSB0YXJnZXRcclxuICAgICAgICBjb25zdCBkeCA9IGN1cnJlbnRQb3MueCAtIHRoaXMudGFyZ2V0UG9zaXRpb24ueDtcclxuICAgICAgICBjb25zdCBkeiA9IGN1cnJlbnRQb3MueiAtIHRoaXMudGFyZ2V0UG9zaXRpb24uejtcclxuICAgICAgICBjb25zdCBkaXN0U3EgPSBkeCAqIGR4ICsgZHogKiBkejtcclxuXHJcbiAgICAgICAgaWYgKGRpc3RTcSA8PSB0aGlzLnN0b3BwaW5nRGlzdGFuY2UgKiB0aGlzLnN0b3BwaW5nRGlzdGFuY2UpIHtcclxuICAgICAgICAgICAgdGhpcy5zdG9wKCk7XHJcbiAgICAgICAgICAgIHJldHVybjtcclxuICAgICAgICB9XHJcblxyXG4gICAgICAgIHRoaXMuaXNNb3ZpbmcgPSB0cnVlO1xyXG5cclxuICAgICAgICAvLyAyLiBQdXRhciBrYXJha3RlciBtZW5naGFkYXAga2UgYXJhaCB0YXJnZXQgZGVuZ2FuIG1vZGVsUm90YXRpb25PZmZzZXQgeWFuZyBiZW5hclxyXG4gICAgICAgIGlmICh0aGlzLnJvdGF0ZVRvd2FyZHNUYXJnZXQpIHtcclxuICAgICAgICAgICAgdGhpcy5tb3ZlRGlyZWN0aW9uLnN1YjIodGhpcy50YXJnZXRQb3NpdGlvbiwgY3VycmVudFBvcyk7XHJcbiAgICAgICAgICAgIHRoaXMubW92ZURpcmVjdGlvbi55ID0gMDtcclxuXHJcbiAgICAgICAgICAgIGlmICh0aGlzLm1vdmVEaXJlY3Rpb24ubGVuZ3RoU3EoKSA+IDAuMDAwMSkge1xyXG4gICAgICAgICAgICAgICAgdGhpcy5tb3ZlRGlyZWN0aW9uLm5vcm1hbGl6ZSgpO1xyXG4gICAgICAgICAgICAgICAgXHJcbiAgICAgICAgICAgICAgICAvLyBNZW5naGl0dW5nIHN1ZHV0IGhhZGFwICgteCwgLXopIHNlc3VhaSBrb29yZGluYXQgUGxheUNhbnZhcyArIG9mZnNldCBtb2RlbFxyXG4gICAgICAgICAgICAgICAgY29uc3Qgb2Zmc2V0ID0gdGhpcy5tb2RlbFJvdGF0aW9uT2Zmc2V0IHx8IDA7XHJcbiAgICAgICAgICAgICAgICBjb25zdCB0YXJnZXRBbmdsZSA9IE1hdGguYXRhbjIoLXRoaXMubW92ZURpcmVjdGlvbi54LCAtdGhpcy5tb3ZlRGlyZWN0aW9uLnopICogcGMubWF0aC5SQURfVE9fREVHICsgb2Zmc2V0O1xyXG4gICAgICAgICAgICAgICAgdGhpcy50YXJnZXRSb3RhdGlvbi5zZXRGcm9tRXVsZXJBbmdsZXMoMCwgdGFyZ2V0QW5nbGUsIDApO1xyXG5cclxuICAgICAgICAgICAgICAgIGNvbnN0IHJvdEZhY3RvciA9IHBjLm1hdGguY2xhbXAodGhpcy50dXJuU3BlZWQgKiBkdCwgMCwgMSk7XHJcbiAgICAgICAgICAgICAgICB0aGlzLmN1cnJlbnRSb3RhdGlvbi5jb3B5KHRoaXMuZW50aXR5LmdldFJvdGF0aW9uKCkpO1xyXG4gICAgICAgICAgICAgICAgdGhpcy5jdXJyZW50Um90YXRpb24uc2xlcnAodGhpcy5jdXJyZW50Um90YXRpb24sIHRoaXMudGFyZ2V0Um90YXRpb24sIHJvdEZhY3Rvcik7XHJcbiAgICAgICAgICAgICAgICB0aGlzLmVudGl0eS5zZXRSb3RhdGlvbih0aGlzLmN1cnJlbnRSb3RhdGlvbik7XHJcbiAgICAgICAgICAgIH1cclxuICAgICAgICB9XHJcblxyXG4gICAgICAgIC8vIDMuIEhpdHVuZyBwZXJwaW5kYWhhbiBwb3Npc2kgbWVuZ2d1bmFrYW4gTW92ZVRvd2FyZC5tb3ZlXHJcbiAgICAgICAgY29uc3QgbWF4RGVsdGEgPSB0aGlzLnNwZWVkICogZHQ7XHJcbiAgICAgICAgTW92ZVRvd2FyZC5tb3ZlKGN1cnJlbnRQb3MsIHRoaXMudGFyZ2V0UG9zaXRpb24sIG1heERlbHRhLCB0aGlzLm5leHRQb3NpdGlvbik7XHJcblxyXG4gICAgICAgIC8vIEtldGluZ2dpYW4gWSBkaXBlcnRhaGFua2FuIGRhcmkgcG9zaXNpIGF3YWwgZW50aXR5XHJcbiAgICAgICAgdGhpcy5uZXh0UG9zaXRpb24ueSA9IGN1cnJlbnRQb3MueTtcclxuXHJcbiAgICAgICAgLy8gNC4gVXBkYXRlIHBvc2lzaSBrZSBFbnRpdHkgLyBSaWdpZGJvZHlcclxuICAgICAgICBpZiAodGhpcy5lbnRpdHkucmlnaWRib2R5KSB7XHJcbiAgICAgICAgICAgIHRoaXMuZW50aXR5LnJpZ2lkYm9keS50ZWxlcG9ydCh0aGlzLm5leHRQb3NpdGlvbik7XHJcbiAgICAgICAgfSBlbHNlIHtcclxuICAgICAgICAgICAgdGhpcy5lbnRpdHkuc2V0UG9zaXRpb24odGhpcy5uZXh0UG9zaXRpb24pO1xyXG4gICAgICAgIH1cclxuICAgIH1cclxufVxyXG4iXX0=