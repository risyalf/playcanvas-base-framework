"use strict";
class PlayerMovement extends pc.ScriptType {
    constructor() {
        super(...arguments);
        this.animComponent = null;
        this.legacyAnimComponent = null;
    }
    initialize() {
        // Otomatis cari kamera di scene jika belum di-assign
        if (!this.cameraEntity) {
            this.cameraEntity = this.app.root.findByName('Camera');
            if (!this.cameraEntity && this.app.systems.camera?.cameras?.[0]) {
                this.cameraEntity = this.app.systems.camera.cameras[0].entity;
            }
        }
        // Inisialisasi Input & Movement berdasarkan controlMode
        if (this.controlMode === 3) {
            this.input = new ClickInput(this.app, this.cameraEntity, this.entity);
            this.movement = new ClickMovement(this.entity);
        }
        else {
            this.input = new InputKeyboard(this.app);
            this.movement = this.movementType === 1 ? new PhysicsMovement(this.entity) : new TransformMovement(this.entity);
        }
        this.speed = new Stat(this.baseValueSpeed);
        this.direction = new pc.Vec3();
        this.currentRotation = new pc.Quat();
        this.targetRotation = new pc.Quat();
        this.moveDirection = new pc.Vec3();
        this.camForward = new pc.Vec3();
        this.camRight = new pc.Vec3();
        this.currentAnim = '';
        // Inisialisasi animasi default (Idle) jika menggunakan komponen Animation legacy atau Anim Component
        this.animComponent = this.getAnimComponent();
        this.legacyAnimComponent = this.getLegacyAnimationComponent();
        if (this.legacyAnimComponent) {
            this.currentAnim = this.idleAnim;
            this.legacyAnimComponent.play(this.idleAnim, 0.2);
            this.legacyAnimComponent.loop = true;
        }
        else if (this.animComponent) {
            this.animComponent.setBoolean('isMoving', false);
        }
        this.on('destroy', () => {
            this.input?.destroy();
        });
    }
    update(dt) {
        let moveSpeed = this.speed.value;
        // Shift untuk lari cepat (Sprint seperti Genshin Impact)
        const isSprinting = !!this.app.keyboard?.isPressed(pc.KEY_SHIFT);
        if (isSprinting) {
            moveSpeed *= this.sprintMultiplier;
        }
        if (this.controlMode === 0) {
            // ==============================================================
            // Mode 0: Genshin Impact Style (Camera-Relative Movement)
            // W = Menuju arah pandang kamera
            // S = Mundur dari pandangan kamera
            // A/D = Bergerak ke kiri/kanan pandangan kamera
            // Karakter berputar mulus menghadap arah gerakan.
            // Kamera bebas berputar 360 derajat mengelilingi karakter saat diam.
            // ==============================================================
            const inputX = this.input.value.x; // A: -1, D: +1
            const inputZ = this.input.value.z; // W: -1, S: +1
            const cam = this.cameraEntity;
            if (cam) {
                // Ambil vektor forward dan right dari kamera pada bidang horizontal (XZ)
                this.camForward.copy(cam.forward);
                this.camForward.y = 0;
                this.camForward.normalize();
                this.camRight.copy(cam.right);
                this.camRight.y = 0;
                this.camRight.normalize();
                // Hitung arah gerak relatif terhadap kamera (Bebas Garbage Collector)
                this.moveDirection.set(this.camRight.x * inputX + this.camForward.x * (-inputZ), 0, this.camRight.z * inputX + this.camForward.z * (-inputZ));
            }
            else {
                this.moveDirection.set(inputX, 0, inputZ);
            }
            const isMoving = this.moveDirection.lengthSq() > 0;
            if (isMoving) {
                this.moveDirection.normalize();
                // 1. Karakter berputar mulus menghadap arah pergerakan
                const offset = this.modelRotationOffset || 0;
                const targetAngle = Math.atan2(-this.moveDirection.x, -this.moveDirection.z) * pc.math.RAD_TO_DEG + offset;
                this.targetRotation.setFromEulerAngles(0, targetAngle, 0);
                const rotFactor = pc.math.clamp(this.rotationSpeed * dt, 0, 1);
                this.currentRotation.copy(this.entity.getRotation());
                this.currentRotation.slerp(this.currentRotation, this.targetRotation, rotFactor);
                if (this.entity.rigidbody && this.movementType === 1) {
                    this.entity.rigidbody.teleport(this.entity.getPosition(), this.currentRotation);
                }
                else {
                    this.entity.setRotation(this.currentRotation);
                }
                // 2. Berikan kecepatan ke arah gerakan
                this.direction.copy(this.moveDirection).mulScalar(moveSpeed);
            }
            else {
                this.direction.set(0, 0, 0);
            }
            this.movement.doMove(this.direction, dt);
            this.updateAnimation(isMoving, moveSpeed);
        }
        else if (this.controlMode === 1) {
            // ==============================================================
            // Mode 1: Tank / Turn Controls (A/D Rotasi, W/S Maju-Mundur)
            // ==============================================================
            const turnInput = this.input.value.x;
            const moveInput = -this.input.value.z;
            if (Math.abs(turnInput) > 0) {
                const turnAngle = -turnInput * this.turnSpeed * dt;
                this.entity.rotate(0, turnAngle, 0);
                if (this.entity.rigidbody && this.movementType === 1) {
                    this.entity.rigidbody.teleport(this.entity.getPosition(), this.entity.getRotation());
                }
            }
            if (Math.abs(moveInput) > 0) {
                this.direction.copy(this.entity.forward).mulScalar(moveInput * moveSpeed);
            }
            else {
                this.direction.set(0, 0, 0);
            }
            this.movement.doMove(this.direction, dt);
            this.updateAnimation(Math.abs(moveInput) > 0, moveSpeed);
        }
        else if (this.controlMode === 2) {
            // ==============================================================
            // Mode 2: Free Strafe (Sumbu Dunia)
            // ==============================================================
            this.direction.copy(this.input.value);
            const isMoving = this.direction.lengthSq() > 0;
            if (isMoving) {
                this.direction.mulScalar(moveSpeed);
                if (this.isometricMode) {
                    const angle = -Math.PI * 0.25;
                    const rx = Math.cos(angle);
                    const rz = Math.sin(angle);
                    const rotatedX = this.direction.x * rx - this.direction.z * rz;
                    const rotatedZ = this.direction.z * rx + this.direction.x * rz;
                    this.direction.set(rotatedX, 0, rotatedZ);
                }
                const offset = this.modelRotationOffset || 0;
                const targetAngle = Math.atan2(-this.direction.x, -this.direction.z) * pc.math.RAD_TO_DEG + offset;
                this.targetRotation.setFromEulerAngles(0, targetAngle, 0);
                const rotFactor = pc.math.clamp(this.rotationSpeed * dt, 0, 1);
                this.currentRotation.copy(this.entity.getRotation());
                this.currentRotation.slerp(this.currentRotation, this.targetRotation, rotFactor);
                if (this.entity.rigidbody && this.movementType === 1) {
                    this.entity.rigidbody.teleport(this.entity.getPosition(), this.currentRotation);
                }
                else {
                    this.entity.setRotation(this.currentRotation);
                }
            }
            this.movement.doMove(this.direction, dt);
            this.updateAnimation(isMoving, moveSpeed);
        }
        else if (this.controlMode === 3) {
            // ==============================================================
            // Mode 3: Point & Click (Raycast & MoveToward)
            // ==============================================================
            const clickInput = this.input;
            const clickMove = this.movement;
            clickMove.speed = moveSpeed;
            clickMove.turnSpeed = this.rotationSpeed;
            clickMove.modelRotationOffset = this.modelRotationOffset || 0;
            if (clickInput.hasTarget) {
                clickMove.doMove(clickInput.targetPosition, dt);
            }
            const isMoving = clickMove.isMoving;
            this.updateAnimation(isMoving, moveSpeed);
        }
    }
    updateAnimation(isMoving, currentSpeed) {
        const targetAnim = isMoving ? this.runAnim : this.idleAnim;
        // 1. Dukungan untuk Anim Component modern (Anim State Graph) - cek entity sendiri atau child
        const animComp = this.animComponent || (this.animComponent = this.getAnimComponent());
        if (animComp) {
            animComp.setBoolean('isMoving', isMoving);
            // animComp.setFloat('speed', isMoving ? currentSpeed : 0);
        }
        // 2. Dukungan untuk Animation Component legacy - cek entity sendiri atau child
        const legacyAnim = this.legacyAnimComponent || (this.legacyAnimComponent = this.getLegacyAnimationComponent());
        if (legacyAnim) {
            if (this.currentAnim !== targetAnim) {
                this.currentAnim = targetAnim;
                legacyAnim.play(targetAnim, 0.2);
            }
        }
    }
    getAnimComponent() {
        // Cek jika entity child khusus di-assign via attribute
        if (this.animEntity) {
            if (this.animEntity.anim)
                return this.animEntity.anim;
            if (typeof this.animEntity.findComponent === 'function') {
                const comp = this.animEntity.findComponent('anim');
                if (comp)
                    return comp;
            }
        }
        // Cek pada entity ini langsung
        if (this.entity.anim)
            return this.entity.anim;
        // Cek pada seluruh hirarki child menggunakan findComponent
        if (typeof this.entity.findComponent === 'function') {
            const comp = this.entity.findComponent('anim');
            if (comp)
                return comp;
        }
        // Fallback: cek anak-anak langsung (direct children)
        if (this.entity.children && this.entity.children.length > 0) {
            for (const child of this.entity.children) {
                const anim = child.anim;
                if (anim)
                    return anim;
            }
        }
        return null;
    }
    getLegacyAnimationComponent() {
        // Cek jika entity child khusus di-assign via attribute
        if (this.animEntity) {
            if (this.animEntity.animation)
                return this.animEntity.animation;
            if (typeof this.animEntity.findComponent === 'function') {
                const comp = this.animEntity.findComponent('animation');
                if (comp)
                    return comp;
            }
        }
        // Cek pada entity ini langsung
        if (this.entity.animation)
            return this.entity.animation;
        // Cek pada seluruh hirarki child menggunakan findComponent
        if (typeof this.entity.findComponent === 'function') {
            const comp = this.entity.findComponent('animation');
            if (comp)
                return comp;
        }
        // Fallback: cek anak-anak langsung (direct children)
        if (this.entity.children && this.entity.children.length > 0) {
            for (const child of this.entity.children) {
                const anim = child.animation;
                if (anim)
                    return anim;
            }
        }
        return null;
    }
}
pc.registerScript(PlayerMovement, "playerMovement");
PlayerMovement.attributes.add("controlMode", {
    type: 'number',
    default: 0,
    enum: [
        { 'Genshin Impact (Camera-Relative)': 0 },
        { 'Turn/Tank (A/D Rotasi, W/S Maju-Mundur)': 1 },
        { 'Free Strafe (Sumbu Dunia)': 2 },
        { 'Click to Move (Point & Click)': 3 }
    ],
    title: "Control Mode",
    description: "Pilih gaya kontrol pergerakan karakter"
});
PlayerMovement.attributes.add("cameraEntity", {
    type: 'entity',
    title: "Camera Entity",
    description: "Kamera yang menjadi patokan arah gerak (kosongkan jika otomatis cari 'Camera')"
});
PlayerMovement.attributes.add("animEntity", {
    type: 'entity',
    title: "Anim Entity",
    description: "Child entity yang memiliki komponen Anim/Animation (opsional, jika kosong akan otomatis dicari di child)"
});
PlayerMovement.attributes.add("baseValueSpeed", {
    type: 'number',
    default: 2.5,
    min: 0.5,
    max: 20,
    precision: 2,
    description: "Kecepatan jalan normal karakter"
});
PlayerMovement.attributes.add("sprintMultiplier", {
    type: 'number',
    default: 1.8,
    min: 1.0,
    max: 3.0,
    precision: 2,
    title: "Sprint Multiplier",
    description: "Pengali kecepatan saat menahan tombol Shift"
});
PlayerMovement.attributes.add("rotationSpeed", {
    type: 'number',
    default: 15,
    min: 1,
    max: 40,
    title: "Rotation Speed",
    description: "Kecepatan karakter berputar menghadap arah jalan"
});
PlayerMovement.attributes.add("modelRotationOffset", {
    type: 'number',
    default: 180,
    title: "Model Rotation Offset",
    description: "Offset sudut hadap model (180 jika model menghadap ke belakang/kamera, 0 jika normal)"
});
PlayerMovement.attributes.add("turnSpeed", {
    type: 'number',
    default: 130,
    min: 30,
    max: 360,
    title: "Turn Speed (Mode Tank)",
    description: "Kecepatan rotasi belok di tempat saat Mode Tank"
});
PlayerMovement.attributes.add("movementType", {
    type: 'number',
    default: 0,
    enum: [
        { 'Transform': 0 },
        { 'Physics': 1 }
    ]
});
PlayerMovement.attributes.add("isometricMode", {
    type: 'boolean',
    default: false,
    title: "Isometric Mode",
    description: "Centang hanya jika menggunakan kamera isometrik 45 derajat"
});
PlayerMovement.attributes.add("idleAnim", {
    type: 'string',
    default: 'idle',
    title: "Idle Anim Name",
    description: "Nama animasi saat diam (idle)"
});
PlayerMovement.attributes.add("runAnim", {
    type: 'string',
    default: 'run',
    title: "Run/Walk Anim Name",
    description: "Nama animasi saat berjalan/berlari"
});
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoicGxheWVyLW1vdmVtZW50LmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vc3JjL3BsYXllci9wbGF5ZXItbW92ZW1lbnQudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6IjtBQUFBLE1BQU0sY0FBZSxTQUFRLEVBQUUsQ0FBQyxVQUFVO0lBQTFDOztRQTBCWSxrQkFBYSxHQUE0QixJQUFJLENBQUM7UUFDOUMsd0JBQW1CLEdBQWlDLElBQUksQ0FBQztJQXVSckUsQ0FBQztJQXJSRyxVQUFVO1FBQ04scURBQXFEO1FBQ3JELElBQUksQ0FBQyxJQUFJLENBQUMsWUFBWSxFQUFFLENBQUM7WUFDckIsSUFBSSxDQUFDLFlBQVksR0FBRyxJQUFJLENBQUMsR0FBRyxDQUFDLElBQUksQ0FBQyxVQUFVLENBQUMsUUFBUSxDQUFjLENBQUM7WUFDcEUsSUFBSSxDQUFDLElBQUksQ0FBQyxZQUFZLElBQUssSUFBSSxDQUFDLEdBQUcsQ0FBQyxPQUFlLENBQUMsTUFBTSxFQUFFLE9BQU8sRUFBRSxDQUFDLENBQUMsQ0FBQyxFQUFFLENBQUM7Z0JBQ3ZFLElBQUksQ0FBQyxZQUFZLEdBQUksSUFBSSxDQUFDLEdBQUcsQ0FBQyxPQUFlLENBQUMsTUFBTSxDQUFDLE9BQU8sQ0FBQyxDQUFDLENBQUMsQ0FBQyxNQUFNLENBQUM7WUFDM0UsQ0FBQztRQUNMLENBQUM7UUFFRCx3REFBd0Q7UUFDeEQsSUFBSSxJQUFJLENBQUMsV0FBVyxLQUFLLENBQUMsRUFBRSxDQUFDO1lBQ3pCLElBQUksQ0FBQyxLQUFLLEdBQUcsSUFBSSxVQUFVLENBQUMsSUFBSSxDQUFDLEdBQUcsRUFBRSxJQUFJLENBQUMsWUFBWSxFQUFFLElBQUksQ0FBQyxNQUFNLENBQUMsQ0FBQztZQUN0RSxJQUFJLENBQUMsUUFBUSxHQUFHLElBQUksYUFBYSxDQUFDLElBQUksQ0FBQyxNQUFNLENBQUMsQ0FBQztRQUNuRCxDQUFDO2FBQU0sQ0FBQztZQUNKLElBQUksQ0FBQyxLQUFLLEdBQUcsSUFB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LEVBQUUsUUFBUTtJQUNkLE9BQU8sRUFBRSxLQUFLO0lBQ2QsS0FBSyxFQUFFLG9CQUFvQjtJQUMzQixXQUFXLEVBQUUsb0NBQW9DO0NBQ3BELENBQUMsQ0FBQyIsInNvdXJjZXNDb250ZW50IjpbImNsYXNzIFBsYXllck1vdmVtZW50IGV4dGVuZHMgcGMuU2NyaXB0VHlwZSB7XG4gICAgbW92ZW1lbnQ6IElNb3ZlbWVudDtcbiAgICBzcGVlZDogSVN0YXQ7XG4gICAgaW5wdXQ6IElJbnB1dDtcbiAgICBiYXNlVmFsdWVTcGVlZDogbnVtYmVyO1xuICAgIG1vdmVtZW50VHlwZTogbnVtYmVyO1xuICAgIGRpcmVjdGlvbjogcGMuVmVjMztcblxuICAgIC8vIEF0dHJpYnV0ZSBrb25maWd1cmFzaVxuICAgIGNvbnRyb2xNb2RlOiBudW1iZXI7XG4gICAgY2FtZXJhRW50aXR5OiBwYy5FbnRpdHk7XG4gICAgYW5pbUVudGl0eTogcGMuRW50aXR5O1xuICAgIHNwcmludE11bHRpcGxpZXI6IG51bWJlcjtcbiAgICByb3RhdGlvblNwZWVkOiBudW1iZXI7XG4gICAgdHVyblNwZWVkOiBudW1iZXI7XG4gICAgbW9kZWxSb3RhdGlvbk9mZnNldDogbnVtYmVyO1xuICAgIGlzb21ldHJpY01vZGU6IGJvb2xlYW47XG4gICAgaWRsZUFuaW06IHN0cmluZztcbiAgICBydW5BbmltOiBzdHJpbmc7XG5cbiAgICBwcml2YXRlIGN1cnJlbnRSb3RhdGlvbjogcGMuUXVhdDtcbiAgICBwcml2YXRlIHRhcmdldFJvdGF0aW9uOiBwYy5RdWF0O1xuICAgIHByaXZhdGUgbW92ZURpcmVjdGlvbjogcGMuVmVjMztcbiAgICBwcml2YXRlIGNhbUZvcndhcmQ6IHBjLlZlYzM7XG4gICAgcHJpdmF0ZSBjYW1SaWdodDogcGMuVmVjMztcbiAgICBwcml2YXRlIGN1cnJlbnRBbmltOiBzdHJpbmc7XG4gICAgcHJpdmF0ZSBhbmltQ29tcG9uZW50OiBwYy5BbmltQ29tcG9uZW50IHwgbnVsbCA9IG51bGw7XG4gICAgcHJpdmF0ZSBsZWdhY3lBbmltQ29tcG9uZW50OiBwYy5BbmltYXRpb25Db21wb25lbnQgfCBudWxsID0gbnVsbDtcblxuICAgIGluaXRpYWxpemUoKSB7XG4gICAgICAgIC8vIE90b21hdGlzIGNhcmkga2FtZXJhIGRpIHNjZW5lIGppa2EgYmVsdW0gZGktYXNzaWduXG4gICAgICAgIGlmICghdGhpcy5jYW1lcmFFbnRpdHkpIHtcbiAgICAgICAgICAgIHRoaXMuY2FtZXJhRW50aXR5ID0gdGhpcy5hcHAucm9vdC5maW5kQnlOYW1lKCdDYW1lcmEnKSBhcyBwYy5FbnRpdHk7XG4gICAgICAgICAgICBpZiAoIXRoaXMuY2FtZXJhRW50aXR5ICYmICh0aGlzLmFwcC5zeXN0ZW1zIGFzIGFueSkuY2FtZXJhPy5jYW1lcmFzPy5bMF0pIHtcbiAgICAgICAgICAgICAgICB0aGlzLmNhbWVyYUVudGl0eSA9ICh0aGlzLmFwcC5zeXN0ZW1zIGFzIGFueSkuY2FtZXJhLmNhbWVyYXNbMF0uZW50aXR5O1xuICAgICAgICAgICAgfVxuICAgICAgICB9XG5cbiAgICAgICAgLy8gSW5pc2lhbGlzYXNpIElucHV0ICYgTW92ZW1lbnQgYmVyZGFzYXJrYW4gY29udHJvbE1vZGVcbiAgICAgICAgaWYgKHRoaXMuY29udHJvbE1vZGUgPT09IDMpIHtcbiAgICAgICAgICAgIHRoaXMuaW5wdXQgPSBuZXcgQ2xpY2tJbnB1dCh0aGlzLmFwcCwgdGhpcy5jYW1lcmFFbnRpdHksIHRoaXMuZW50aXR5KTtcbiAgICAgICAgICAgIHRoaXMubW92ZW1lbnQgPSBuZXcgQ2xpY2tNb3ZlbWVudCh0aGlzLmVudGl0eSk7XG4gICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICB0aGlzLmlucHV0ID0gbmV3IElucHV0S2V5Ym9hcmQodGhpcy5hcHApO1xuICAgICAgICAgICAgdGhpcy5tb3ZlbWVudCA9IHRoaXMubW92ZW1lbnRUeXBlID09PSAxID8gbmV3IFBoeXNpY3NNb3ZlbWVudCh0aGlzLmVudGl0eSkgOiBuZXcgVHJhbnNmb3JtTW92ZW1lbnQodGhpcy5lbnRpdHkpO1xuICAgICAgICB9XG5cbiAgICAgICAgdGhpcy5zcGVlZCA9IG5ldyBTdGF0KHRoaXMuYmFzZVZhbHVlU3BlZWQpIGFzIElTdGF0O1xuICAgICAgICB0aGlzLmRpcmVjdGlvbiA9IG5ldyBwYy5WZWMzKCk7XG5cbiAgICAgICAgdGhpcy5jdXJyZW50Um90YXRpb24gPSBuZXcgcGMuUXVhdCgpO1xuICAgICAgICB0aGlzLnRhcmdldFJvdGF0aW9uID0gbmV3IHBjLlF1YXQoKTtcbiAgICAgICAgdGhpcy5tb3ZlRGlyZWN0aW9uID0gbmV3IHBjLlZlYzMoKTtcbiAgICAgICAgdGhpcy5jYW1Gb3J3YXJkID0gbmV3IHBjLlZlYzMoKTtcbiAgICAgICAgdGhpcy5jYW1SaWdodCA9IG5ldyBwYy5WZWMzKCk7XG4gICAgICAgIHRoaXMuY3VycmVudEFuaW0gPSAnJztcblxuICAgICAgICAvLyBJbmlzaWFsaXNhc2kgYW5pbWFzaSBkZWZhdWx0IChJZGxlKSBqaWthIG1lbmdndW5ha2FuIGtvbXBvbmVuIEFuaW1hdGlvbiBsZWdhY3kgYXRhdSBBbmltIENvbXBvbmVudFxuICAgICAgICB0aGlzLmFuaW1Db21wb25lbnQgPSB0aGlzLmdldEFuaW1Db21wb25lbnQoKTtcbiAgICAgICAgdGhpcy5sZWdhY3lBbmltQ29tcG9uZW50ID0gdGhpcy5nZXRMZWdhY3lBbmltYXRpb25Db21wb25lbnQoKTtcblxuICAgICAgICBpZiAodGhpcy5sZWdhY3lBbmltQ29tcG9uZW50KSB7XG4gICAgICAgICAgICB0aGlzLmN1cnJlbnRBbmltID0gdGhpcy5pZGxlQW5pbTtcbiAgICAgICAgICAgIHRoaXMubGVnYWN5QW5pbUNvbXBvbmVudC5wbGF5KHRoaXMuaWRsZUFuaW0sIDAuMik7XG4gICAgICAgICAgICB0aGlzLmxlZ2FjeUFuaW1Db21wb25lbnQubG9vcCA9IHRydWU7XG4gICAgICAgIH0gZWxzZSBpZiAodGhpcy5hbmltQ29tcG9uZW50KSB7XG4gICAgICAgICAgICB0aGlzLmFuaW1Db21wb25lbnQuc2V0Qm9vbGVhbignaXNNb3ZpbmcnLCBmYWxzZSk7XG4gICAgICAgIH1cblxuICAgICAgICB0aGlzLm9uKCdkZXN0cm95JywgKCkgPT4ge1xuICAgICAgICAgICAgdGhpcy5pbnB1dD8uZGVzdHJveSgpO1xuICAgICAgICB9KTtcbiAgICB9XG5cbiAgICB1cGRhdGUoZHQ6IG51bWJlcikge1xuICAgICAgICBsZXQgbW92ZVNwZWVkID0gdGhpcy5zcGVlZC52YWx1ZTtcblxuICAgICAgICAvLyBTaGlmdCB1bnR1ayBsYXJpIGNlcGF0IChTcHJpbnQgc2VwZXJ0aSBHZW5zaGluIEltcGFjdClcbiAgICAgICAgY29uc3QgaXNTcHJpbnRpbmcgPSAhIXRoaXMuYXBwLmtleWJvYXJkPy5pc1ByZXNzZWQocGMuS0VZX1NISUZUKTtcbiAgICAgICAgaWYgKGlzU3ByaW50aW5nKSB7XG4gICAgICAgICAgICBtb3ZlU3BlZWQgKj0gdGhpcy5zcHJpbnRNdWx0aXBsaWVyO1xuICAgICAgICB9XG5cbiAgICAgICAgaWYgKHRoaXMuY29udHJvbE1vZGUgPT09IDApIHtcbiAgICAgICAgICAgIC8vID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09XG4gICAgICAgICAgICAvLyBNb2RlIDA6IEdlbnNoaW4gSW1wYWN0IFN0eWxlIChDYW1lcmEtUmVsYXRpdmUgTW92ZW1lbnQpXG4gICAgICAgICAgICAvLyBXID0gTWVudWp1IGFyYWggcGFuZGFuZyBrYW1lcmFcbiAgICAgICAgICAgIC8vIFMgPSBNdW5kdXIgZGFyaSBwYW5kYW5nYW4ga2FtZXJhXG4gICAgICAgICAgICAvLyBBL0QgPSBCZXJnZXJhayBrZSBraXJpL2thbmFuIHBhbmRhbmdhbiBrYW1lcmFcbiAgICAgICAgICAgIC8vIEthcmFrdGVyIGJlcnB1dGFyIG11bHVzIG1lbmdoYWRhcCBhcmFoIGdlcmFrYW4uXG4gICAgICAgICAgICAvLyBLYW1lcmEgYmViYXMgYmVycHV0YXIgMzYwIGRlcmFqYXQgbWVuZ2VsaWxpbmdpIGthcmFrdGVyIHNhYXQgZGlhbS5cbiAgICAgICAgICAgIC8vID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09XG4gICAgICAgICAgICBjb25zdCBpbnB1dFggPSB0aGlzLmlucHV0LnZhbHVlLng7IC8vIEE6IC0xLCBEOiArMVxuICAgICAgICAgICAgY29uc3QgaW5wdXRaID0gdGhpcy5pbnB1dC52YWx1ZS56OyAvLyBXOiAtMSwgUzogKzFcblxuICAgICAgICAgICAgY29uc3QgY2FtID0gdGhpcy5jYW1lcmFFbnRpdHk7XG4gICAgICAgICAgICBpZiAoY2FtKSB7XG4gICAgICAgICAgICAgICAgLy8gQW1iaWwgdmVrdG9yIGZvcndhcmQgZGFuIHJpZ2h0IGRhcmkga2FtZXJhIHBhZGEgYmlkYW5nIGhvcml6b250YWwgKFhaKVxuICAgICAgICAgICAgICAgIHRoaXMuY2FtRm9yd2FyZC5jb3B5KGNhbS5mb3J3YXJkKTtcbiAgICAgICAgICAgICAgICB0aGlzLmNhbUZvcndhcmQueSA9IDA7XG4gICAgICAgICAgICAgICAgdGhpcy5jYW1Gb3J3YXJkLm5vcm1hbGl6ZSgpO1xuXG4gICAgICAgICAgICAgICAgdGhpcy5jYW1SaWdodC5jb3B5KGNhbS5yaWdodCk7XG4gICAgICAgICAgICAgICAgdGhpcy5jYW1SaWdodC55ID0gMDtcbiAgICAgICAgICAgICAgICB0aGlzLmNhbVJpZ2h0Lm5vcm1hbGl6ZSgpO1xuXG4gICAgICAgICAgICAgICAgLy8gSGl0dW5nIGFyYWggZ2VyYWsgcmVsYXRpZiB0ZXJoYWRhcCBrYW1lcmEgKEJlYmFzIEdhcmJhZ2UgQ29sbGVjdG9yKVxuICAgICAgICAgICAgICAgIHRoaXMubW92ZURpcmVjdGlvbi5zZXQoXG4gICAgICAgICAgICAgICAgICAgIHRoaXMuY2FtUmlnaHQueCAqIGlucHV0WCArIHRoaXMuY2FtRm9yd2FyZC54ICogKC1pbnB1dFopLFxuICAgICAgICAgICAgICAgICAgICAwLFxuICAgICAgICAgICAgICAgICAgICB0aGlzLmNhbVJpZ2h0LnogKiBpbnB1dFggKyB0aGlzLmNhbUZvcndhcmQueiAqICgtaW5wdXRaKVxuICAgICAgICAgICAgICAgICk7XG4gICAgICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgICAgIHRoaXMubW92ZURpcmVjdGlvbi5zZXQoaW5wdXRYLCAwLCBpbnB1dFopO1xuICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICBjb25zdCBpc01vdmluZyA9IHRoaXMubW92ZURpcmVjdGlvbi5sZW5ndGhTcSgpID4gMDtcblxuICAgICAgICAgICAgaWYgKGlzTW92aW5nKSB7XG4gICAgICAgICAgICAgICAgdGhpcy5tb3ZlRGlyZWN0aW9uLm5vcm1hbGl6ZSgpO1xuXG4gICAgICAgICAgICAgICAgLy8gMS4gS2FyYWt0ZXIgYmVycHV0YXIgbXVsdXMgbWVuZ2hhZGFwIGFyYWggcGVyZ2VyYWthblxuICAgICAgICAgICAgICAgIGNvbnN0IG9mZnNldCA9IHRoaXMubW9kZWxSb3RhdGlvbk9mZnNldCB8fCAwO1xuICAgICAgICAgICAgICAgIGNvbnN0IHRhcmdldEFuZ2xlID0gTWF0aC5hdGFuMigtdGhpcy5tb3ZlRGlyZWN0aW9uLngsIC10aGlzLm1vdmVEaXJlY3Rpb24ueikgKiBwYy5tYXRoLlJBRF9UT19ERUcgKyBvZmZzZXQ7XG4gICAgICAgICAgICAgICAgdGhpcy50YXJnZXRSb3RhdGlvbi5zZXRGcm9tRXVsZXJBbmdsZXMoMCwgdGFyZ2V0QW5nbGUsIDApO1xuXG4gICAgICAgICAgICAgICAgY29uc3Qgcm90RmFjdG9yID0gcGMubWF0aC5jbGFtcCh0aGlzLnJvdGF0aW9uU3BlZWQgKiBkdCwgMCwgMSk7XG4gICAgICAgICAgICAgICAgdGhpcy5jdXJyZW50Um90YXRpb24uY29weSh0aGlzLmVudGl0eS5nZXRSb3RhdGlvbigpKTtcbiAgICAgICAgICAgICAgICB0aGlzLmN1cnJlbnRSb3RhdGlvbi5zbGVycCh0aGlzLmN1cnJlbnRSb3RhdGlvbiwgdGhpcy50YXJnZXRSb3RhdGlvbiwgcm90RmFjdG9yKTtcblxuICAgICAgICAgICAgICAgIGlmICh0aGlzLmVudGl0eS5yaWdpZGJvZHkgJiYgdGhpcy5tb3ZlbWVudFR5cGUgPT09IDEpIHtcbiAgICAgICAgICAgICAgICAgICAgdGhpcy5lbnRpdHkucmlnaWRib2R5LnRlbGVwb3J0KHRoaXMuZW50aXR5LmdldFBvc2l0aW9uKCksIHRoaXMuY3VycmVudFJvdGF0aW9uKTtcbiAgICAgICAgICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgICAgICAgICB0aGlzLmVudGl0eS5zZXRSb3RhdGlvbih0aGlzLmN1cnJlbnRSb3RhdGlvbik7XG4gICAgICAgICAgICAgICAgfVxuXG4gICAgICAgICAgICAgICAgLy8gMi4gQmVyaWthbiBrZWNlcGF0YW4ga2UgYXJhaCBnZXJha2FuXG4gICAgICAgICAgICAgICAgdGhpcy5kaXJlY3Rpb24uY29weSh0aGlzLm1vdmVEaXJlY3Rpb24pLm11bFNjYWxhcihtb3ZlU3BlZWQpO1xuICAgICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgICAgICB0aGlzLmRpcmVjdGlvbi5zZXQoMCwgMCwgMCk7XG4gICAgICAgICAgICB9XG5cbiAgICAgICAgICAgIHRoaXMubW92ZW1lbnQuZG9Nb3ZlKHRoaXMuZGlyZWN0aW9uLCBkdCk7XG4gICAgICAgICAgICB0aGlzLnVwZGF0ZUFuaW1hdGlvbihpc01vdmluZywgbW92ZVNwZWVkKTtcblxuICAgICAgICB9IGVsc2UgaWYgKHRoaXMuY29udHJvbE1vZGUgPT09IDEpIHtcbiAgICAgICAgICAgIC8vID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09XG4gICAgICAgICAgICAvLyBNb2RlIDE6IFRhbmsgLyBUdXJuIENvbnRyb2xzIChBL0QgUm90YXNpLCBXL1MgTWFqdS1NdW5kdXIpXG4gICAgICAgICAgICAvLyA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PVxuICAgICAgICAgICAgY29uc3QgdHVybklucHV0ID0gdGhpcy5pbnB1dC52YWx1ZS54O1xuICAgICAgICAgICAgY29uc3QgbW92ZUlucHV0ID0gLXRoaXMuaW5wdXQudmFsdWUuejtcblxuICAgICAgICAgICAgaWYgKE1hdGguYWJzKHR1cm5JbnB1dCkgPiAwKSB7XG4gICAgICAgICAgICAgICAgY29uc3QgdHVybkFuZ2xlID0gLXR1cm5JbnB1dCAqIHRoaXMudHVyblNwZWVkICogZHQ7XG4gICAgICAgICAgICAgICAgdGhpcy5lbnRpdHkucm90YXRlKDAsIHR1cm5BbmdsZSwgMCk7XG5cbiAgICAgICAgICAgICAgICBpZiAodGhpcy5lbnRpdHkucmlnaWRib2R5ICYmIHRoaXMubW92ZW1lbnRUeXBlID09PSAxKSB7XG4gICAgICAgICAgICAgICAgICAgIHRoaXMuZW50aXR5LnJpZ2lkYm9keS50ZWxlcG9ydCh0aGlzLmVudGl0eS5nZXRQb3NpdGlvbigpLCB0aGlzLmVudGl0eS5nZXRSb3RhdGlvbigpKTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICB9XG5cbiAgICAgICAgICAgIGlmIChNYXRoLmFicyhtb3ZlSW5wdXQpID4gMCkge1xuICAgICAgICAgICAgICAgIHRoaXMuZGlyZWN0aW9uLmNvcHkodGhpcy5lbnRpdHkuZm9yd2FyZCkubXVsU2NhbGFyKG1vdmVJbnB1dCAqIG1vdmVTcGVlZCk7XG4gICAgICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgICAgICAgIHRoaXMuZGlyZWN0aW9uLnNldCgwLCAwLCAwKTtcbiAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgdGhpcy5tb3ZlbWVudC5kb01vdmUodGhpcy5kaXJlY3Rpb24sIGR0KTtcbiAgICAgICAgICAgIHRoaXMudXBkYXRlQW5pbWF0aW9uKE1hdGguYWJzKG1vdmVJbnB1dCkgPiAwLCBtb3ZlU3BlZWQpO1xuXG4gICAgICAgIH0gZWxzZSBpZiAodGhpcy5jb250cm9sTW9kZSA9PT0gMikge1xuICAgICAgICAgICAgLy8gPT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT1cbiAgICAgICAgICAgIC8vIE1vZGUgMjogRnJlZSBTdHJhZmUgKFN1bWJ1IER1bmlhKVxuICAgICAgICAgICAgLy8gPT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT1cbiAgICAgICAgICAgIHRoaXMuZGlyZWN0aW9uLmNvcHkodGhpcy5pbnB1dC52YWx1ZSk7XG4gICAgICAgICAgICBjb25zdCBpc01vdmluZyA9IHRoaXMuZGlyZWN0aW9uLmxlbmd0aFNxKCkgPiAwO1xuXG4gICAgICAgICAgICBpZiAoaXNNb3ZpbmcpIHtcbiAgICAgICAgICAgICAgICB0aGlzLmRpcmVjdGlvbi5tdWxTY2FsYXIobW92ZVNwZWVkKTtcblxuICAgICAgICAgICAgICAgIGlmICh0aGlzLmlzb21ldHJpY01vZGUpIHtcbiAgICAgICAgICAgICAgICAgICAgY29uc3QgYW5nbGUgPSAtTWF0aC5QSSAqIDAuMjU7XG4gICAgICAgICAgICAgICAgICAgIGNvbnN0IHJ4ID0gTWF0aC5jb3MoYW5nbGUpO1xuICAgICAgICAgICAgICAgICAgICBjb25zdCByeiA9IE1hdGguc2luKGFuZ2xlKTtcbiAgICAgICAgICAgICAgICAgICAgY29uc3Qgcm90YXRlZFggPSB0aGlzLmRpcmVjdGlvbi54ICogcnggLSB0aGlzLmRpcmVjdGlvbi56ICogcno7XG4gICAgICAgICAgICAgICAgICAgIGNvbnN0IHJvdGF0ZWRaID0gdGhpcy5kaXJlY3Rpb24ueiAqIHJ4ICsgdGhpcy5kaXJlY3Rpb24ueCAqIHJ6O1xuICAgICAgICAgICAgICAgICAgICB0aGlzLmRpcmVjdGlvbi5zZXQocm90YXRlZFgsIDAsIHJvdGF0ZWRaKTtcbiAgICAgICAgICAgICAgICB9XG5cbiAgICAgICAgICAgICAgICBjb25zdCBvZmZzZXQgPSB0aGlzLm1vZGVsUm90YXRpb25PZmZzZXQgfHwgMDtcbiAgICAgICAgICAgICAgICBjb25zdCB0YXJnZXRBbmdsZSA9IE1hdGguYXRhbjIoLXRoaXMuZGlyZWN0aW9uLngsIC10aGlzLmRpcmVjdGlvbi56KSAqIHBjLm1hdGguUkFEX1RPX0RFRyArIG9mZnNldDtcbiAgICAgICAgICAgICAgICB0aGlzLnRhcmdldFJvdGF0aW9uLnNldEZyb21FdWxlckFuZ2xlcygwLCB0YXJnZXRBbmdsZSwgMCk7XG5cbiAgICAgICAgICAgICAgICBjb25zdCByb3RGYWN0b3IgPSBwYy5tYXRoLmNsYW1wKHRoaXMucm90YXRpb25TcGVlZCAqIGR0LCAwLCAxKTtcbiAgICAgICAgICAgICAgICB0aGlzLmN1cnJlbnRSb3RhdGlvbi5jb3B5KHRoaXMuZW50aXR5LmdldFJvdGF0aW9uKCkpO1xuICAgICAgICAgICAgICAgIHRoaXMuY3VycmVudFJvdGF0aW9uLnNsZXJwKHRoaXMuY3VycmVudFJvdGF0aW9uLCB0aGlzLnRhcmdldFJvdGF0aW9uLCByb3RGYWN0b3IpO1xuXG4gICAgICAgICAgICAgICAgaWYgKHRoaXMuZW50aXR5LnJpZ2lkYm9keSAmJiB0aGlzLm1vdmVtZW50VHlwZSA9PT0gMSkge1xuICAgICAgICAgICAgICAgICAgICB0aGlzLmVudGl0eS5yaWdpZGJvZHkudGVsZXBvcnQodGhpcy5lbnRpdHkuZ2V0UG9zaXRpb24oKSwgdGhpcy5jdXJyZW50Um90YXRpb24pO1xuICAgICAgICAgICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICAgICAgICAgIHRoaXMuZW50aXR5LnNldFJvdGF0aW9uKHRoaXMuY3VycmVudFJvdGF0aW9uKTtcbiAgICAgICAgICAgICAgICB9XG4gICAgICAgICAgICB9XG5cbiAgICAgICAgICAgIHRoaXMubW92ZW1lbnQuZG9Nb3ZlKHRoaXMuZGlyZWN0aW9uLCBkdCk7XG4gICAgICAgICAgICB0aGlzLnVwZGF0ZUFuaW1hdGlvbihpc01vdmluZywgbW92ZVNwZWVkKTtcblxuICAgICAgICB9IGVsc2UgaWYgKHRoaXMuY29udHJvbE1vZGUgPT09IDMpIHtcbiAgICAgICAgICAgIC8vID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09XG4gICAgICAgICAgICAvLyBNb2RlIDM6IFBvaW50ICYgQ2xpY2sgKFJheWNhc3QgJiBNb3ZlVG93YXJkKVxuICAgICAgICAgICAgLy8gPT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT1cbiAgICAgICAgICAgIGNvbnN0IGNsaWNrSW5wdXQgPSB0aGlzLmlucHV0IGFzIENsaWNrSW5wdXQ7XG4gICAgICAgICAgICBjb25zdCBjbGlja01vdmUgPSB0aGlzLm1vdmVtZW50IGFzIENsaWNrTW92ZW1lbnQ7XG5cbiAgICAgICAgICAgIGNsaWNrTW92ZS5zcGVlZCA9IG1vdmVTcGVlZDtcbiAgICAgICAgICAgIGNsaWNrTW92ZS50dXJuU3BlZWQgPSB0aGlzLnJvdGF0aW9uU3BlZWQ7XG4gICAgICAgICAgICBjbGlja01vdmUubW9kZWxSb3RhdGlvbk9mZnNldCA9IHRoaXMubW9kZWxSb3RhdGlvbk9mZnNldCB8fCAwO1xuXG4gICAgICAgICAgICBpZiAoY2xpY2tJbnB1dC5oYXNUYXJnZXQpIHtcbiAgICAgICAgICAgICAgICBjbGlja01vdmUuZG9Nb3ZlKGNsaWNrSW5wdXQudGFyZ2V0UG9zaXRpb24sIGR0KTtcbiAgICAgICAgICAgIH1cblxuICAgICAgICAgICAgY29uc3QgaXNNb3ZpbmcgPSBjbGlja01vdmUuaXNNb3Zpbmc7XG4gICAgICAgICAgICB0aGlzLnVwZGF0ZUFuaW1hdGlvbihpc01vdmluZywgbW92ZVNwZWVkKTtcbiAgICAgICAgfVxuICAgIH1cblxuICAgIHByaXZhdGUgdXBkYXRlQW5pbWF0aW9uKGlzTW92aW5nOiBib29sZWFuLCBjdXJyZW50U3BlZWQ6IG51bWJlcikge1xuICAgICAgICBjb25zdCB0YXJnZXRBbmltID0gaXNNb3ZpbmcgPyB0aGlzLnJ1bkFuaW0gOiB0aGlzLmlkbGVBbmltO1xuXG4gICAgICAgIC8vIDEuIER1a3VuZ2FuIHVudHVrIEFuaW0gQ29tcG9uZW50IG1vZGVybiAoQW5pbSBTdGF0ZSBHcmFwaCkgLSBjZWsgZW50aXR5IHNlbmRpcmkgYXRhdSBjaGlsZFxuICAgICAgICBjb25zdCBhbmltQ29tcCA9IHRoaXMuYW5pbUNvbXBvbmVudCB8fCAodGhpcy5hbmltQ29tcG9uZW50ID0gdGhpcy5nZXRBbmltQ29tcG9uZW50KCkpO1xuICAgICAgICBpZiAoYW5pbUNvbXApIHtcbiAgICAgICAgICAgIGFuaW1Db21wLnNldEJvb2xlYW4oJ2lzTW92aW5nJywgaXNNb3ZpbmcpO1xuICAgICAgICAgICAgLy8gYW5pbUNvbXAuc2V0RmxvYXQoJ3NwZWVkJywgaXNNb3ZpbmcgPyBjdXJyZW50U3BlZWQgOiAwKTtcbiAgICAgICAgfVxuXG4gICAgICAgIC8vIDIuIER1a3VuZ2FuIHVudHVrIEFuaW1hdGlvbiBDb21wb25lbnQgbGVnYWN5IC0gY2VrIGVudGl0eSBzZW5kaXJpIGF0YXUgY2hpbGRcbiAgICAgICAgY29uc3QgbGVnYWN5QW5pbSA9IHRoaXMubGVnYWN5QW5pbUNvbXBvbmVudCB8fCAodGhpcy5sZWdhY3lBbmltQ29tcG9uZW50ID0gdGhpcy5nZXRMZWdhY3lBbmltYXRpb25Db21wb25lbnQoKSk7XG4gICAgICAgIGlmIChsZWdhY3lBbmltKSB7XG4gICAgICAgICAgICBpZiAodGhpcy5jdXJyZW50QW5pbSAhPT0gdGFyZ2V0QW5pbSkge1xuICAgICAgICAgICAgICAgIHRoaXMuY3VycmVudEFuaW0gPSB0YXJnZXRBbmltO1xuICAgICAgICAgICAgICAgIGxlZ2FjeUFuaW0ucGxheSh0YXJnZXRBbmltLCAwLjIpO1xuICAgICAgICAgICAgfVxuICAgICAgICB9XG4gICAgfVxuXG4gICAgcHJpdmF0ZSBnZXRBbmltQ29tcG9uZW50KCk6IHBjLkFuaW1Db21wb25lbnQgfCBudWxsIHtcbiAgICAgICAgLy8gQ2VrIGppa2EgZW50aXR5IGNoaWxkIGtodXN1cyBkaS1hc3NpZ24gdmlhIGF0dHJpYnV0ZVxuICAgICAgICBpZiAodGhpcy5hbmltRW50aXR5KSB7XG4gICAgICAgICAgICBpZiAodGhpcy5hbmltRW50aXR5LmFuaW0pIHJldHVybiB0aGlzLmFuaW1FbnRpdHkuYW5pbTtcbiAgICAgICAgICAgIGlmICh0eXBlb2YgKHRoaXMuYW5pbUVudGl0eSBhcyBhbnkpLmZpbmRDb21wb25lbnQgPT09ICdmdW5jdGlvbicpIHtcbiAgICAgICAgICAgICAgICBjb25zdCBjb21wID0gKHRoaXMuYW5pbUVudGl0eSBhcyBhbnkpLmZpbmRDb21wb25lbnQoJ2FuaW0nKSBhcyBwYy5BbmltQ29tcG9uZW50O1xuICAgICAgICAgICAgICAgIGlmIChjb21wKSByZXR1cm4gY29tcDtcbiAgICAgICAgICAgIH1cbiAgICAgICAgfVxuXG4gICAgICAgIC8vIENlayBwYWRhIGVudGl0eSBpbmkgbGFuZ3N1bmdcbiAgICAgICAgaWYgKHRoaXMuZW50aXR5LmFuaW0pIHJldHVybiB0aGlzLmVudGl0eS5hbmltO1xuXG4gICAgICAgIC8vIENlayBwYWRhIHNlbHVydWggaGlyYXJraSBjaGlsZCBtZW5nZ3VuYWthbiBmaW5kQ29tcG9uZW50XG4gICAgICAgIGlmICh0eXBlb2YgKHRoaXMuZW50aXR5IGFzIGFueSkuZmluZENvbXBvbmVudCA9PT0gJ2Z1bmN0aW9uJykge1xuICAgICAgICAgICAgY29uc3QgY29tcCA9ICh0aGlzLmVudGl0eSBhcyBhbnkpLmZpbmRDb21wb25lbnQoJ2FuaW0nKSBhcyBwYy5BbmltQ29tcG9uZW50O1xuICAgICAgICAgICAgaWYgKGNvbXApIHJldHVybiBjb21wO1xuICAgICAgICB9XG5cbiAgICAgICAgLy8gRmFsbGJhY2s6IGNlayBhbmFrLWFuYWsgbGFuZ3N1bmcgKGRpcmVjdCBjaGlsZHJlbilcbiAgICAgICAgaWYgKHRoaXMuZW50aXR5LmNoaWxkcmVuICYmIHRoaXMuZW50aXR5LmNoaWxkcmVuLmxlbmd0aCA+IDApIHtcbiAgICAgICAgICAgIGZvciAoY29uc3QgY2hpbGQgb2YgdGhpcy5lbnRpdHkuY2hpbGRyZW4pIHtcbiAgICAgICAgICAgICAgICBjb25zdCBhbmltID0gKGNoaWxkIGFzIHBjLkVudGl0eSkuYW5pbTtcbiAgICAgICAgICAgICAgICBpZiAoYW5pbSkgcmV0dXJuIGFuaW07XG4gICAgICAgICAgICB9XG4gICAgICAgIH1cblxuICAgICAgICByZXR1cm4gbnVsbDtcbiAgICB9XG5cbiAgICBwcml2YXRlIGdldExlZ2FjeUFuaW1hdGlvbkNvbXBvbmVudCgpOiBwYy5BbmltYXRpb25Db21wb25lbnQgfCBudWxsIHtcbiAgICAgICAgLy8gQ2VrIGppa2EgZW50aXR5IGNoaWxkIGtodXN1cyBkaS1hc3NpZ24gdmlhIGF0dHJpYnV0ZVxuICAgICAgICBpZiAodGhpcy5hbmltRW50aXR5KSB7XG4gICAgICAgICAgICBpZiAodGhpcy5hbmltRW50aXR5LmFuaW1hdGlvbikgcmV0dXJuIHRoaXMuYW5pbUVudGl0eS5hbmltYXRpb247XG4gICAgICAgICAgICBpZiAodHlwZW9mICh0aGlzLmFuaW1FbnRpdHkgYXMgYW55KS5maW5kQ29tcG9uZW50ID09PSAnZnVuY3Rpb24nKSB7XG4gICAgICAgICAgICAgICAgY29uc3QgY29tcCA9ICh0aGlzLmFuaW1FbnRpdHkgYXMgYW55KS5maW5kQ29tcG9uZW50KCdhbmltYXRpb24nKSBhcyBwYy5BbmltYXRpb25Db21wb25lbnQ7XG4gICAgICAgICAgICAgICAgaWYgKGNvbXApIHJldHVybiBjb21wO1xuICAgICAgICAgICAgfVxuICAgICAgICB9XG5cbiAgICAgICAgLy8gQ2VrIHBhZGEgZW50aXR5IGluaSBsYW5nc3VuZ1xuICAgICAgICBpZiAodGhpcy5lbnRpdHkuYW5pbWF0aW9uKSByZXR1cm4gdGhpcy5lbnRpdHkuYW5pbWF0aW9uO1xuXG4gICAgICAgIC8vIENlayBwYWRhIHNlbHVydWggaGlyYXJraSBjaGlsZCBtZW5nZ3VuYWthbiBmaW5kQ29tcG9uZW50XG4gICAgICAgIGlmICh0eXBlb2YgKHRoaXMuZW50aXR5IGFzIGFueSkuZmluZENvbXBvbmVudCA9PT0gJ2Z1bmN0aW9uJykge1xuICAgICAgICAgICAgY29uc3QgY29tcCA9ICh0aGlzLmVudGl0eSBhcyBhbnkpLmZpbmRDb21wb25lbnQoJ2FuaW1hdGlvbicpIGFzIHBjLkFuaW1hdGlvbkNvbXBvbmVudDtcbiAgICAgICAgICAgIGlmIChjb21wKSByZXR1cm4gY29tcDtcbiAgICAgICAgfVxuXG4gICAgICAgIC8vIEZhbGxiYWNrOiBjZWsgYW5hay1hbmFrIGxhbmdzdW5nIChkaXJlY3QgY2hpbGRyZW4pXG4gICAgICAgIGlmICh0aGlzLmVudGl0eS5jaGlsZHJlbiAmJiB0aGlzLmVudGl0eS5jaGlsZHJlbi5sZW5ndGggPiAwKSB7XG4gICAgICAgICAgICBmb3IgKGNvbnN0IGNoaWxkIG9mIHRoaXMuZW50aXR5LmNoaWxkcmVuKSB7XG4gICAgICAgICAgICAgICAgY29uc3QgYW5pbSA9IChjaGlsZCBhcyBwYy5FbnRpdHkpLmFuaW1hdGlvbjtcbiAgICAgICAgICAgICAgICBpZiAoYW5pbSkgcmV0dXJuIGFuaW07XG4gICAgICAgICAgICB9XG4gICAgICAgIH1cblxuICAgICAgICByZXR1cm4gbnVsbDtcbiAgICB9XG59XG5cbnBjLnJlZ2lzdGVyU2NyaXB0KFBsYXllck1vdmVtZW50LCBcInBsYXllck1vdmVtZW50XCIpO1xuXG5QbGF5ZXJNb3ZlbWVudC5hdHRyaWJ1dGVzLmFkZChcImNvbnRyb2xNb2RlXCIsIHtcbiAgICB0eXBlOiAnbnVtYmVyJyxcbiAgICBkZWZhdWx0OiAwLFxuICAgIGVudW06IFtcbiAgICAgICAgeyAnR2Vuc2hpbiBJbXBhY3QgKENhbWVyYS1SZWxhdGl2ZSknOiAwIH0sXG4gICAgICAgIHsgJ1R1cm4vVGFuayAoQS9EIFJvdGFzaSwgVy9TIE1hanUtTXVuZHVyKSc6IDEgfSxcbiAgICAgICAgeyAnRnJlZSBTdHJhZmUgKFN1bWJ1IER1bmlhKSc6IDIgfSxcbiAgICAgICAgeyAnQ2xpY2sgdG8gTW92ZSAoUG9pbnQgJiBDbGljayknOiAzIH1cbiAgICBdLFxuICAgIHRpdGxlOiBcIkNvbnRyb2wgTW9kZVwiLFxuICAgIGRlc2NyaXB0aW9uOiBcIlBpbGloIGdheWEga29udHJvbCBwZXJnZXJha2FuIGthcmFrdGVyXCJcbn0pO1xuXG5QbGF5ZXJNb3ZlbWVudC5hdHRyaWJ1dGVzLmFkZChcImNhbWVyYUVudGl0eVwiLCB7XG4gICAgdHlwZTogJ2VudGl0eScsXG4gICAgdGl0bGU6IFwiQ2FtZXJhIEVudGl0eVwiLFxuICAgIGRlc2NyaXB0aW9uOiBcIkthbWVyYSB5YW5nIG1lbmphZGkgcGF0b2thbiBhcmFoIGdlcmFrIChrb3NvbmdrYW4gamlrYSBvdG9tYXRpcyBjYXJpICdDYW1lcmEnKVwiXG59KTtcblxuUGxheWVyTW92ZW1lbnQuYXR0cmlidXRlcy5hZGQoXCJhbmltRW50aXR5XCIsIHtcbiAgICB0eXBlOiAnZW50aXR5JyxcbiAgICB0aXRsZTogXCJBbmltIEVudGl0eVwiLFxuICAgIGRlc2NyaXB0aW9uOiBcIkNoaWxkIGVudGl0eSB5YW5nIG1lbWlsaWtpIGtvbXBvbmVuIEFuaW0vQW5pbWF0aW9uIChvcHNpb25hbCwgamlrYSBrb3NvbmcgYWthbiBvdG9tYXRpcyBkaWNhcmkgZGkgY2hpbGQpXCJcbn0pO1xuXG5QbGF5ZXJNb3ZlbWVudC5hdHRyaWJ1dGVzLmFkZChcImJhc2VWYWx1ZVNwZWVkXCIsIHtcbiAgICB0eXBlOiAnbnVtYmVyJyxcbiAgICBkZWZhdWx0OiAyLjUsXG4gICAgbWluOiAwLjUsXG4gICAgbWF4OiAyMCxcbiAgICBwcmVjaXNpb246IDIsXG4gICAgZGVzY3JpcHRpb246IFwiS2VjZXBhdGFuIGphbGFuIG5vcm1hbCBrYXJha3RlclwiXG59KTtcblxuUGxheWVyTW92ZW1lbnQuYXR0cmlidXRlcy5hZGQoXCJzcHJpbnRNdWx0aXBsaWVyXCIsIHtcbiAgICB0eXBlOiAnbnVtYmVyJyxcbiAgICBkZWZhdWx0OiAxLjgsXG4gICAgbWluOiAxLjAsXG4gICAgbWF4OiAzLjAsXG4gICAgcHJlY2lzaW9uOiAyLFxuICAgIHRpdGxlOiBcIlNwcmludCBNdWx0aXBsaWVyXCIsXG4gICAgZGVzY3JpcHRpb246IFwiUGVuZ2FsaSBrZWNlcGF0YW4gc2FhdCBtZW5haGFuIHRvbWJvbCBTaGlmdFwiXG59KTtcblxuUGxheWVyTW92ZW1lbnQuYXR0cmlidXRlcy5hZGQoXCJyb3RhdGlvblNwZWVkXCIsIHtcbiAgICB0eXBlOiAnbnVtYmVyJyxcbiAgICBkZWZhdWx0OiAxNSxcbiAgICBtaW46IDEsXG4gICAgbWF4OiA0MCxcbiAgICB0aXRsZTogXCJSb3RhdGlvbiBTcGVlZFwiLFxuICAgIGRlc2NyaXB0aW9uOiBcIktlY2VwYXRhbiBrYXJha3RlciBiZXJwdXRhciBtZW5naGFkYXAgYXJhaCBqYWxhblwiXG59KTtcblxuUGxheWVyTW92ZW1lbnQuYXR0cmlidXRlcy5hZGQoXCJtb2RlbFJvdGF0aW9uT2Zmc2V0XCIsIHtcbiAgICB0eXBlOiAnbnVtYmVyJyxcbiAgICBkZWZhdWx0OiAxODAsXG4gICAgdGl0bGU6IFwiTW9kZWwgUm90YXRpb24gT2Zmc2V0XCIsXG4gICAgZGVzY3JpcHRpb246IFwiT2Zmc2V0IHN1ZHV0IGhhZGFwIG1vZGVsICgxODAgamlrYSBtb2RlbCBtZW5naGFkYXAga2UgYmVsYWthbmcva2FtZXJhLCAwIGppa2Egbm9ybWFsKVwiXG59KTtcblxuUGxheWVyTW92ZW1lbnQuYXR0cmlidXRlcy5hZGQoXCJ0dXJuU3BlZWRcIiwge1xuICAgIHR5cGU6ICdudW1iZXInLFxuICAgIGRlZmF1bHQ6IDEzMCxcbiAgICBtaW46IDMwLFxuICAgIG1heDogMzYwLFxuICAgIHRpdGxlOiBcIlR1cm4gU3BlZWQgKE1vZGUgVGFuaylcIixcbiAgICBkZXNjcmlwdGlvbjogXCJLZWNlcGF0YW4gcm90YXNpIGJlbG9rIGRpIHRlbXBhdCBzYWF0IE1vZGUgVGFua1wiXG59KTtcblxuUGxheWVyTW92ZW1lbnQuYXR0cmlidXRlcy5hZGQoXCJtb3ZlbWVudFR5cGVcIiwge1xuICAgIHR5cGU6ICdudW1iZXInLFxuICAgIGRlZmF1bHQ6IDAsXG4gICAgZW51bTogW1xuICAgICAgICB7ICdUcmFuc2Zvcm0nOiAwIH0sXG4gICAgICAgIHsgJ1BoeXNpY3MnOiAxIH1cbiAgICBdXG59KTtcblxuUGxheWVyTW92ZW1lbnQuYXR0cmlidXRlcy5hZGQoXCJpc29tZXRyaWNNb2RlXCIsIHtcbiAgICB0eXBlOiAnYm9vbGVhbicsXG4gICAgZGVmYXVsdDogZmFsc2UsXG4gICAgdGl0bGU6IFwiSXNvbWV0cmljIE1vZGVcIixcbiAgICBkZXNjcmlwdGlvbjogXCJDZW50YW5nIGhhbnlhIGppa2EgbWVuZ2d1bmFrYW4ga2FtZXJhIGlzb21ldHJpayA0NSBkZXJhamF0XCJcbn0pO1xuXG5QbGF5ZXJNb3ZlbWVudC5hdHRyaWJ1dGVzLmFkZChcImlkbGVBbmltXCIsIHtcbiAgICB0eXBlOiAnc3RyaW5nJyxcbiAgICBkZWZhdWx0OiAnaWRsZScsXG4gICAgdGl0bGU6IFwiSWRsZSBBbmltIE5hbWVcIixcbiAgICBkZXNjcmlwdGlvbjogXCJOYW1hIGFuaW1hc2kgc2FhdCBkaWFtIChpZGxlKVwiXG59KTtcblxuUGxheWVyTW92ZW1lbnQuYXR0cmlidXRlcy5hZGQoXCJydW5BbmltXCIsIHtcbiAgICB0eXBlOiAnc3RyaW5nJyxcbiAgICBkZWZhdWx0OiAncnVuJyxcbiAgICB0aXRsZTogXCJSdW4vV2FsayBBbmltIE5hbWVcIixcbiAgICBkZXNjcmlwdGlvbjogXCJOYW1hIGFuaW1hc2kgc2FhdCBiZXJqYWxhbi9iZXJsYXJpXCJcbn0pO1xuIl19