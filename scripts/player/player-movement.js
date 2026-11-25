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
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoicGxheWVyLW1vdmVtZW50LmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vc3JjL3BsYXllci9wbGF5ZXItbW92ZW1lbnQudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6IjtBQUFBLE1BQU0sY0FBZSxTQUFRLEVBQUUsQ0FBQyxVQUFVO0lBQTFDOztRQTBCWSxrQkFBYSxHQUE0QixJQUFJLENBQUM7UUFDOUMsd0JBQW1CLEdBQWlDLElBQUksQ0FBQztJQXVSckUsQ0FBQztJQXJSRyxVQUFVO1FBQ04scURBQXFEO1FBQ3JELElBQUksQ0FBQyxJQUFJLENBQUMsWUFBWSxFQUFFLENBQUM7WUFDckIsSUFBSSxDQUFDLFlBQVksR0FBRyxJQUFJLENBQUMsR0FBRyxDQUFDLElBQUksQ0FBQyxVQUFVLENBQUMsUUFBUSxDQUFjLENBQUM7WUFDcEUsSUFBSSxDQUFDLElBQUksQ0FBQyxZQUFZLElBQUssSUFBSSxDQUFDLEdBQUcsQ0FBQyxPQUFlLENBQUMsTUFBTSxFQUFFLE9BQU8sRUFBRSxDQUFDLENBQUMsQ0FBQyxFQUFFLENBQUM7Z0JBQ3ZFLElBQUksQ0FBQyxZQUFZLEdBQUksSUFBSSxDQUFDLEdBQUcsQ0FBQyxPQUFlLENBQUMsTUFBTSxDQUFDLE9BQU8sQ0FBQyxDQUFDLENBQUMsQ0FBQyxNQUFNLENBQUM7WUFDM0UsQ0FBQztRQUNMLENBQUM7UUFFRCx3REFBd0Q7UUFDeEQsSUFBSSxJQUFJLENBQUMsV0FBVyxLQUFLLENBQUMsRUFBRSxDQUFDO1lBQ3pCLElBQUksQ0FBQyxLQUFLLEdBQUcsSUFBSSxVQUFVLENBQUMsSUFBSSxDQUFDLEdBQUcsRUFBRSxJQUFJLENBQUMsWUFBWSxFQUFFLElBQUksQ0FBQyxNQUFNLENBQUMsQ0FBQztZQUN0RSxJQUFJLENBQUMsUUFBUSxHQUFHLElBQUksYUFBYSxDQUFDLElBQUksQ0FBQyxNQUFNLENBQUMsQ0FBQztRQUNuRCxDQUFDO2FBQU0sQ0FBQztZQUNKLElBQUksQ0FBQyxLQUFLLEdBQUcsSUFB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LEVBQUUsUUFBUTtJQUNkLE9BQU8sRUFBRSxLQUFLO0lBQ2QsS0FBSyxFQUFFLG9CQUFvQjtJQUMzQixXQUFXLEVBQUUsb0NBQW9DO0NBQ3BELENBQUMsQ0FBQyIsInNvdXJjZXNDb250ZW50IjpbImNsYXNzIFBsYXllck1vdmVtZW50IGV4dGVuZHMgcGMuU2NyaXB0VHlwZSB7XHJcbiAgICBtb3ZlbWVudDogSU1vdmVtZW50O1xyXG4gICAgc3BlZWQ6IElTdGF0O1xyXG4gICAgaW5wdXQ6IElJbnB1dDtcclxuICAgIGJhc2VWYWx1ZVNwZWVkOiBudW1iZXI7XHJcbiAgICBtb3ZlbWVudFR5cGU6IG51bWJlcjtcclxuICAgIGRpcmVjdGlvbjogcGMuVmVjMztcclxuXHJcbiAgICAvLyBBdHRyaWJ1dGUga29uZmlndXJhc2lcclxuICAgIGNvbnRyb2xNb2RlOiBudW1iZXI7XHJcbiAgICBjYW1lcmFFbnRpdHk6IHBjLkVudGl0eTtcclxuICAgIGFuaW1FbnRpdHk6IHBjLkVudGl0eTtcclxuICAgIHNwcmludE11bHRpcGxpZXI6IG51bWJlcjtcclxuICAgIHJvdGF0aW9uU3BlZWQ6IG51bWJlcjtcclxuICAgIHR1cm5TcGVlZDogbnVtYmVyO1xyXG4gICAgbW9kZWxSb3RhdGlvbk9mZnNldDogbnVtYmVyO1xyXG4gICAgaXNvbWV0cmljTW9kZTogYm9vbGVhbjtcclxuICAgIGlkbGVBbmltOiBzdHJpbmc7XHJcbiAgICBydW5BbmltOiBzdHJpbmc7XHJcblxyXG4gICAgcHJpdmF0ZSBjdXJyZW50Um90YXRpb246IHBjLlF1YXQ7XHJcbiAgICBwcml2YXRlIHRhcmdldFJvdGF0aW9uOiBwYy5RdWF0O1xyXG4gICAgcHJpdmF0ZSBtb3ZlRGlyZWN0aW9uOiBwYy5WZWMzO1xyXG4gICAgcHJpdmF0ZSBjYW1Gb3J3YXJkOiBwYy5WZWMzO1xyXG4gICAgcHJpdmF0ZSBjYW1SaWdodDogcGMuVmVjMztcclxuICAgIHByaXZhdGUgY3VycmVudEFuaW06IHN0cmluZztcclxuICAgIHByaXZhdGUgYW5pbUNvbXBvbmVudDogcGMuQW5pbUNvbXBvbmVudCB8IG51bGwgPSBudWxsO1xyXG4gICAgcHJpdmF0ZSBsZWdhY3lBbmltQ29tcG9uZW50OiBwYy5BbmltYXRpb25Db21wb25lbnQgfCBudWxsID0gbnVsbDtcclxuXHJcbiAgICBpbml0aWFsaXplKCkge1xyXG4gICAgICAgIC8vIE90b21hdGlzIGNhcmkga2FtZXJhIGRpIHNjZW5lIGppa2EgYmVsdW0gZGktYXNzaWduXHJcbiAgICAgICAgaWYgKCF0aGlzLmNhbWVyYUVudGl0eSkge1xyXG4gICAgICAgICAgICB0aGlzLmNhbWVyYUVudGl0eSA9IHRoaXMuYXBwLnJvb3QuZmluZEJ5TmFtZSgnQ2FtZXJhJykgYXMgcGMuRW50aXR5O1xyXG4gICAgICAgICAgICBpZiAoIXRoaXMuY2FtZXJhRW50aXR5ICYmICh0aGlzLmFwcC5zeXN0ZW1zIGFzIGFueSkuY2FtZXJhPy5jYW1lcmFzPy5bMF0pIHtcclxuICAgICAgICAgICAgICAgIHRoaXMuY2FtZXJhRW50aXR5ID0gKHRoaXMuYXBwLnN5c3RlbXMgYXMgYW55KS5jYW1lcmEuY2FtZXJhc1swXS5lbnRpdHk7XHJcbiAgICAgICAgICAgIH1cclxuICAgICAgICB9XHJcblxyXG4gICAgICAgIC8vIEluaXNpYWxpc2FzaSBJbnB1dCAmIE1vdmVtZW50IGJlcmRhc2Fya2FuIGNvbnRyb2xNb2RlXHJcbiAgICAgICAgaWYgKHRoaXMuY29udHJvbE1vZGUgPT09IDMpIHtcclxuICAgICAgICAgICAgdGhpcy5pbnB1dCA9IG5ldyBDbGlja0lucHV0KHRoaXMuYXBwLCB0aGlzLmNhbWVyYUVudGl0eSwgdGhpcy5lbnRpdHkpO1xyXG4gICAgICAgICAgICB0aGlzLm1vdmVtZW50ID0gbmV3IENsaWNrTW92ZW1lbnQodGhpcy5lbnRpdHkpO1xyXG4gICAgICAgIH0gZWxzZSB7XHJcbiAgICAgICAgICAgIHRoaXMuaW5wdXQgPSBuZXcgSW5wdXRLZXlib2FyZCh0aGlzLmFwcCk7XHJcbiAgICAgICAgICAgIHRoaXMubW92ZW1lbnQgPSB0aGlzLm1vdmVtZW50VHlwZSA9PT0gMSA/IG5ldyBQaHlzaWNzTW92ZW1lbnQodGhpcy5lbnRpdHkpIDogbmV3IFRyYW5zZm9ybU1vdmVtZW50KHRoaXMuZW50aXR5KTtcclxuICAgICAgICB9XHJcblxyXG4gICAgICAgIHRoaXMuc3BlZWQgPSBuZXcgU3RhdCh0aGlzLmJhc2VWYWx1ZVNwZWVkKSBhcyBJU3RhdDtcclxuICAgICAgICB0aGlzLmRpcmVjdGlvbiA9IG5ldyBwYy5WZWMzKCk7XHJcblxyXG4gICAgICAgIHRoaXMuY3VycmVudFJvdGF0aW9uID0gbmV3IHBjLlF1YXQoKTtcclxuICAgICAgICB0aGlzLnRhcmdldFJvdGF0aW9uID0gbmV3IHBjLlF1YXQoKTtcclxuICAgICAgICB0aGlzLm1vdmVEaXJlY3Rpb24gPSBuZXcgcGMuVmVjMygpO1xyXG4gICAgICAgIHRoaXMuY2FtRm9yd2FyZCA9IG5ldyBwYy5WZWMzKCk7XHJcbiAgICAgICAgdGhpcy5jYW1SaWdodCA9IG5ldyBwYy5WZWMzKCk7XHJcbiAgICAgICAgdGhpcy5jdXJyZW50QW5pbSA9ICcnO1xyXG5cclxuICAgICAgICAvLyBJbmlzaWFsaXNhc2kgYW5pbWFzaSBkZWZhdWx0IChJZGxlKSBqaWthIG1lbmdndW5ha2FuIGtvbXBvbmVuIEFuaW1hdGlvbiBsZWdhY3kgYXRhdSBBbmltIENvbXBvbmVudFxyXG4gICAgICAgIHRoaXMuYW5pbUNvbXBvbmVudCA9IHRoaXMuZ2V0QW5pbUNvbXBvbmVudCgpO1xyXG4gICAgICAgIHRoaXMubGVnYWN5QW5pbUNvbXBvbmVudCA9IHRoaXMuZ2V0TGVnYWN5QW5pbWF0aW9uQ29tcG9uZW50KCk7XHJcblxyXG4gICAgICAgIGlmICh0aGlzLmxlZ2FjeUFuaW1Db21wb25lbnQpIHtcclxuICAgICAgICAgICAgdGhpcy5jdXJyZW50QW5pbSA9IHRoaXMuaWRsZUFuaW07XHJcbiAgICAgICAgICAgIHRoaXMubGVnYWN5QW5pbUNvbXBvbmVudC5wbGF5KHRoaXMuaWRsZUFuaW0sIDAuMik7XHJcbiAgICAgICAgICAgIHRoaXMubGVnYWN5QW5pbUNvbXBvbmVudC5sb29wID0gdHJ1ZTtcclxuICAgICAgICB9IGVsc2UgaWYgKHRoaXMuYW5pbUNvbXBvbmVudCkge1xyXG4gICAgICAgICAgICB0aGlzLmFuaW1Db21wb25lbnQuc2V0Qm9vbGVhbignaXNNb3ZpbmcnLCBmYWxzZSk7XHJcbiAgICAgICAgfVxyXG5cclxuICAgICAgICB0aGlzLm9uKCdkZXN0cm95JywgKCkgPT4ge1xyXG4gICAgICAgICAgICB0aGlzLmlucHV0Py5kZXN0cm95KCk7XHJcbiAgICAgICAgfSk7XHJcbiAgICB9XHJcblxyXG4gICAgdXBkYXRlKGR0OiBudW1iZXIpIHtcclxuICAgICAgICBsZXQgbW92ZVNwZWVkID0gdGhpcy5zcGVlZC52YWx1ZTtcclxuXHJcbiAgICAgICAgLy8gU2hpZnQgdW50dWsgbGFyaSBjZXBhdCAoU3ByaW50IHNlcGVydGkgR2Vuc2hpbiBJbXBhY3QpXHJcbiAgICAgICAgY29uc3QgaXNTcHJpbnRpbmcgPSAhIXRoaXMuYXBwLmtleWJvYXJkPy5pc1ByZXNzZWQocGMuS0VZX1NISUZUKTtcclxuICAgICAgICBpZiAoaXNTcHJpbnRpbmcpIHtcclxuICAgICAgICAgICAgbW92ZVNwZWVkICo9IHRoaXMuc3ByaW50TXVsdGlwbGllcjtcclxuICAgICAgICB9XHJcblxyXG4gICAgICAgIGlmICh0aGlzLmNvbnRyb2xNb2RlID09PSAwKSB7XHJcbiAgICAgICAgICAgIC8vID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09XHJcbiAgICAgICAgICAgIC8vIE1vZGUgMDogR2Vuc2hpbiBJbXBhY3QgU3R5bGUgKENhbWVyYS1SZWxhdGl2ZSBNb3ZlbWVudClcclxuICAgICAgICAgICAgLy8gVyA9IE1lbnVqdSBhcmFoIHBhbmRhbmcga2FtZXJhXHJcbiAgICAgICAgICAgIC8vIFMgPSBNdW5kdXIgZGFyaSBwYW5kYW5nYW4ga2FtZXJhXHJcbiAgICAgICAgICAgIC8vIEEvRCA9IEJlcmdlcmFrIGtlIGtpcmkva2FuYW4gcGFuZGFuZ2FuIGthbWVyYVxyXG4gICAgICAgICAgICAvLyBLYXJha3RlciBiZXJwdXRhciBtdWx1cyBtZW5naGFkYXAgYXJhaCBnZXJha2FuLlxyXG4gICAgICAgICAgICAvLyBLYW1lcmEgYmViYXMgYmVycHV0YXIgMzYwIGRlcmFqYXQgbWVuZ2VsaWxpbmdpIGthcmFrdGVyIHNhYXQgZGlhbS5cclxuICAgICAgICAgICAgLy8gPT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT1cclxuICAgICAgICAgICAgY29uc3QgaW5wdXRYID0gdGhpcy5pbnB1dC52YWx1ZS54OyAvLyBBOiAtMSwgRDogKzFcclxuICAgICAgICAgICAgY29uc3QgaW5wdXRaID0gdGhpcy5pbnB1dC52YWx1ZS56OyAvLyBXOiAtMSwgUzogKzFcclxuXHJcbiAgICAgICAgICAgIGNvbnN0IGNhbSA9IHRoaXMuY2FtZXJhRW50aXR5O1xyXG4gICAgICAgICAgICBpZiAoY2FtKSB7XHJcbiAgICAgICAgICAgICAgICAvLyBBbWJpbCB2ZWt0b3IgZm9yd2FyZCBkYW4gcmlnaHQgZGFyaSBrYW1lcmEgcGFkYSBiaWRhbmcgaG9yaXpvbnRhbCAoWFopXHJcbiAgICAgICAgICAgICAgICB0aGlzLmNhbUZvcndhcmQuY29weShjYW0uZm9yd2FyZCk7XHJcbiAgICAgICAgICAgICAgICB0aGlzLmNhbUZvcndhcmQueSA9IDA7XHJcbiAgICAgICAgICAgICAgICB0aGlzLmNhbUZvcndhcmQubm9ybWFsaXplKCk7XHJcblxyXG4gICAgICAgICAgICAgICAgdGhpcy5jYW1SaWdodC5jb3B5KGNhbS5yaWdodCk7XHJcbiAgICAgICAgICAgICAgICB0aGlzLmNhbVJpZ2h0LnkgPSAwO1xyXG4gICAgICAgICAgICAgICAgdGhpcy5jYW1SaWdodC5ub3JtYWxpemUoKTtcclxuXHJcbiAgICAgICAgICAgICAgICAvLyBIaXR1bmcgYXJhaCBnZXJhayByZWxhdGlmIHRlcmhhZGFwIGthbWVyYSAoQmViYXMgR2FyYmFnZSBDb2xsZWN0b3IpXHJcbiAgICAgICAgICAgICAgICB0aGlzLm1vdmVEaXJlY3Rpb24uc2V0KFxyXG4gICAgICAgICAgICAgICAgICAgIHRoaXMuY2FtUmlnaHQueCAqIGlucHV0WCArIHRoaXMuY2FtRm9yd2FyZC54ICogKC1pbnB1dFopLFxyXG4gICAgICAgICAgICAgICAgICAgIDAsXHJcbiAgICAgICAgICAgICAgICAgICAgdGhpcy5jYW1SaWdodC56ICogaW5wdXRYICsgdGhpcy5jYW1Gb3J3YXJkLnogKiAoLWlucHV0WilcclxuICAgICAgICAgICAgICAgICk7XHJcbiAgICAgICAgICAgIH0gZWxzZSB7XHJcbiAgICAgICAgICAgICAgICB0aGlzLm1vdmVEaXJlY3Rpb24uc2V0KGlucHV0WCwgMCwgaW5wdXRaKTtcclxuICAgICAgICAgICAgfVxyXG5cclxuICAgICAgICAgICAgY29uc3QgaXNNb3ZpbmcgPSB0aGlzLm1vdmVEaXJlY3Rpb24ubGVuZ3RoU3EoKSA+IDA7XHJcblxyXG4gICAgICAgICAgICBpZiAoaXNNb3ZpbmcpIHtcclxuICAgICAgICAgICAgICAgIHRoaXMubW92ZURpcmVjdGlvbi5ub3JtYWxpemUoKTtcclxuXHJcbiAgICAgICAgICAgICAgICAvLyAxLiBLYXJha3RlciBiZXJwdXRhciBtdWx1cyBtZW5naGFkYXAgYXJhaCBwZXJnZXJha2FuXHJcbiAgICAgICAgICAgICAgICBjb25zdCBvZmZzZXQgPSB0aGlzLm1vZGVsUm90YXRpb25PZmZzZXQgfHwgMDtcclxuICAgICAgICAgICAgICAgIGNvbnN0IHRhcmdldEFuZ2xlID0gTWF0aC5hdGFuMigtdGhpcy5tb3ZlRGlyZWN0aW9uLngsIC10aGlzLm1vdmVEaXJlY3Rpb24ueikgKiBwYy5tYXRoLlJBRF9UT19ERUcgKyBvZmZzZXQ7XHJcbiAgICAgICAgICAgICAgICB0aGlzLnRhcmdldFJvdGF0aW9uLnNldEZyb21FdWxlckFuZ2xlcygwLCB0YXJnZXRBbmdsZSwgMCk7XHJcblxyXG4gICAgICAgICAgICAgICAgY29uc3Qgcm90RmFjdG9yID0gcGMubWF0aC5jbGFtcCh0aGlzLnJvdGF0aW9uU3BlZWQgKiBkdCwgMCwgMSk7XHJcbiAgICAgICAgICAgICAgICB0aGlzLmN1cnJlbnRSb3RhdGlvbi5jb3B5KHRoaXMuZW50aXR5LmdldFJvdGF0aW9uKCkpO1xyXG4gICAgICAgICAgICAgICAgdGhpcy5jdXJyZW50Um90YXRpb24uc2xlcnAodGhpcy5jdXJyZW50Um90YXRpb24sIHRoaXMudGFyZ2V0Um90YXRpb24sIHJvdEZhY3Rvcik7XHJcblxyXG4gICAgICAgICAgICAgICAgaWYgKHRoaXMuZW50aXR5LnJpZ2lkYm9keSAmJiB0aGlzLm1vdmVtZW50VHlwZSA9PT0gMSkge1xyXG4gICAgICAgICAgICAgICAgICAgIHRoaXMuZW50aXR5LnJpZ2lkYm9keS50ZWxlcG9ydCh0aGlzLmVudGl0eS5nZXRQb3NpdGlvbigpLCB0aGlzLmN1cnJlbnRSb3RhdGlvbik7XHJcbiAgICAgICAgICAgICAgICB9IGVsc2Uge1xyXG4gICAgICAgICAgICAgICAgICAgIHRoaXMuZW50aXR5LnNldFJvdGF0aW9uKHRoaXMuY3VycmVudFJvdGF0aW9uKTtcclxuICAgICAgICAgICAgICAgIH1cclxuXHJcbiAgICAgICAgICAgICAgICAvLyAyLiBCZXJpa2FuIGtlY2VwYXRhbiBrZSBhcmFoIGdlcmFrYW5cclxuICAgICAgICAgICAgICAgIHRoaXMuZGlyZWN0aW9uLmNvcHkodGhpcy5tb3ZlRGlyZWN0aW9uKS5tdWxTY2FsYXIobW92ZVNwZWVkKTtcclxuICAgICAgICAgICAgfSBlbHNlIHtcclxuICAgICAgICAgICAgICAgIHRoaXMuZGlyZWN0aW9uLnNldCgwLCAwLCAwKTtcclxuICAgICAgICAgICAgfVxyXG5cclxuICAgICAgICAgICAgdGhpcy5tb3ZlbWVudC5kb01vdmUodGhpcy5kaXJlY3Rpb24sIGR0KTtcclxuICAgICAgICAgICAgdGhpcy51cGRhdGVBbmltYXRpb24oaXNNb3ZpbmcsIG1vdmVTcGVlZCk7XHJcblxyXG4gICAgICAgIH0gZWxzZSBpZiAodGhpcy5jb250cm9sTW9kZSA9PT0gMSkge1xyXG4gICAgICAgICAgICAvLyA9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PVxyXG4gICAgICAgICAgICAvLyBNb2RlIDE6IFRhbmsgLyBUdXJuIENvbnRyb2xzIChBL0QgUm90YXNpLCBXL1MgTWFqdS1NdW5kdXIpXHJcbiAgICAgICAgICAgIC8vID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09XHJcbiAgICAgICAgICAgIGNvbnN0IHR1cm5JbnB1dCA9IHRoaXMuaW5wdXQudmFsdWUueDtcclxuICAgICAgICAgICAgY29uc3QgbW92ZUlucHV0ID0gLXRoaXMuaW5wdXQudmFsdWUuejtcclxuXHJcbiAgICAgICAgICAgIGlmIChNYXRoLmFicyh0dXJuSW5wdXQpID4gMCkge1xyXG4gICAgICAgICAgICAgICAgY29uc3QgdHVybkFuZ2xlID0gLXR1cm5JbnB1dCAqIHRoaXMudHVyblNwZWVkICogZHQ7XHJcbiAgICAgICAgICAgICAgICB0aGlzLmVudGl0eS5yb3RhdGUoMCwgdHVybkFuZ2xlLCAwKTtcclxuXHJcbiAgICAgICAgICAgICAgICBpZiAodGhpcy5lbnRpdHkucmlnaWRib2R5ICYmIHRoaXMubW92ZW1lbnRUeXBlID09PSAxKSB7XHJcbiAgICAgICAgICAgICAgICAgICAgdGhpcy5lbnRpdHkucmlnaWRib2R5LnRlbGVwb3J0KHRoaXMuZW50aXR5LmdldFBvc2l0aW9uKCksIHRoaXMuZW50aXR5LmdldFJvdGF0aW9uKCkpO1xyXG4gICAgICAgICAgICAgICAgfVxyXG4gICAgICAgICAgICB9XHJcblxyXG4gICAgICAgICAgICBpZiAoTWF0aC5hYnMobW92ZUlucHV0KSA+IDApIHtcclxuICAgICAgICAgICAgICAgIHRoaXMuZGlyZWN0aW9uLmNvcHkodGhpcy5lbnRpdHkuZm9yd2FyZCkubXVsU2NhbGFyKG1vdmVJbnB1dCAqIG1vdmVTcGVlZCk7XHJcbiAgICAgICAgICAgIH0gZWxzZSB7XHJcbiAgICAgICAgICAgICAgICB0aGlzLmRpcmVjdGlvbi5zZXQoMCwgMCwgMCk7XHJcbiAgICAgICAgICAgIH1cclxuXHJcbiAgICAgICAgICAgIHRoaXMubW92ZW1lbnQuZG9Nb3ZlKHRoaXMuZGlyZWN0aW9uLCBkdCk7XHJcbiAgICAgICAgICAgIHRoaXMudXBkYXRlQW5pbWF0aW9uKE1hdGguYWJzKG1vdmVJbnB1dCkgPiAwLCBtb3ZlU3BlZWQpO1xyXG5cclxuICAgICAgICB9IGVsc2UgaWYgKHRoaXMuY29udHJvbE1vZGUgPT09IDIpIHtcclxuICAgICAgICAgICAgLy8gPT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT1cclxuICAgICAgICAgICAgLy8gTW9kZSAyOiBGcmVlIFN0cmFmZSAoU3VtYnUgRHVuaWEpXHJcbiAgICAgICAgICAgIC8vID09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09XHJcbiAgICAgICAgICAgIHRoaXMuZGlyZWN0aW9uLmNvcHkodGhpcy5pbnB1dC52YWx1ZSk7XHJcbiAgICAgICAgICAgIGNvbnN0IGlzTW92aW5nID0gdGhpcy5kaXJlY3Rpb24ubGVuZ3RoU3EoKSA+IDA7XHJcblxyXG4gICAgICAgICAgICBpZiAoaXNNb3ZpbmcpIHtcclxuICAgICAgICAgICAgICAgIHRoaXMuZGlyZWN0aW9uLm11bFNjYWxhcihtb3ZlU3BlZWQpO1xyXG5cclxuICAgICAgICAgICAgICAgIGlmICh0aGlzLmlzb21ldHJpY01vZGUpIHtcclxuICAgICAgICAgICAgICAgICAgICBjb25zdCBhbmdsZSA9IC1NYXRoLlBJICogMC4yNTtcclxuICAgICAgICAgICAgICAgICAgICBjb25zdCByeCA9IE1hdGguY29zKGFuZ2xlKTtcclxuICAgICAgICAgICAgICAgICAgICBjb25zdCByeiA9IE1hdGguc2luKGFuZ2xlKTtcclxuICAgICAgICAgICAgICAgICAgICBjb25zdCByb3RhdGVkWCA9IHRoaXMuZGlyZWN0aW9uLnggKiByeCAtIHRoaXMuZGlyZWN0aW9uLnogKiByejtcclxuICAgICAgICAgICAgICAgICAgICBjb25zdCByb3RhdGVkWiA9IHRoaXMuZGlyZWN0aW9uLnogKiByeCArIHRoaXMuZGlyZWN0aW9uLnggKiByejtcclxuICAgICAgICAgICAgICAgICAgICB0aGlzLmRpcmVjdGlvbi5zZXQocm90YXRlZFgsIDAsIHJvdGF0ZWRaKTtcclxuICAgICAgICAgICAgICAgIH1cclxuXHJcbiAgICAgICAgICAgICAgICBjb25zdCBvZmZzZXQgPSB0aGlzLm1vZGVsUm90YXRpb25PZmZzZXQgfHwgMDtcclxuICAgICAgICAgICAgICAgIGNvbnN0IHRhcmdldEFuZ2xlID0gTWF0aC5hdGFuMigtdGhpcy5kaXJlY3Rpb24ueCwgLXRoaXMuZGlyZWN0aW9uLnopICogcGMubWF0aC5SQURfVE9fREVHICsgb2Zmc2V0O1xyXG4gICAgICAgICAgICAgICAgdGhpcy50YXJnZXRSb3RhdGlvbi5zZXRGcm9tRXVsZXJBbmdsZXMoMCwgdGFyZ2V0QW5nbGUsIDApO1xyXG5cclxuICAgICAgICAgICAgICAgIGNvbnN0IHJvdEZhY3RvciA9IHBjLm1hdGguY2xhbXAodGhpcy5yb3RhdGlvblNwZWVkICogZHQsIDAsIDEpO1xyXG4gICAgICAgICAgICAgICAgdGhpcy5jdXJyZW50Um90YXRpb24uY29weSh0aGlzLmVudGl0eS5nZXRSb3RhdGlvbigpKTtcclxuICAgICAgICAgICAgICAgIHRoaXMuY3VycmVudFJvdGF0aW9uLnNsZXJwKHRoaXMuY3VycmVudFJvdGF0aW9uLCB0aGlzLnRhcmdldFJvdGF0aW9uLCByb3RGYWN0b3IpO1xyXG5cclxuICAgICAgICAgICAgICAgIGlmICh0aGlzLmVudGl0eS5yaWdpZGJvZHkgJiYgdGhpcy5tb3ZlbWVudFR5cGUgPT09IDEpIHtcclxuICAgICAgICAgICAgICAgICAgICB0aGlzLmVudGl0eS5yaWdpZGJvZHkudGVsZXBvcnQodGhpcy5lbnRpdHkuZ2V0UG9zaXRpb24oKSwgdGhpcy5jdXJyZW50Um90YXRpb24pO1xyXG4gICAgICAgICAgICAgICAgfSBlbHNlIHtcclxuICAgICAgICAgICAgICAgICAgICB0aGlzLmVudGl0eS5zZXRSb3RhdGlvbih0aGlzLmN1cnJlbnRSb3RhdGlvbik7XHJcbiAgICAgICAgICAgICAgICB9XHJcbiAgICAgICAgICAgIH1cclxuXHJcbiAgICAgICAgICAgIHRoaXMubW92ZW1lbnQuZG9Nb3ZlKHRoaXMuZGlyZWN0aW9uLCBkdCk7XHJcbiAgICAgICAgICAgIHRoaXMudXBkYXRlQW5pbWF0aW9uKGlzTW92aW5nLCBtb3ZlU3BlZWQpO1xyXG5cclxuICAgICAgICB9IGVsc2UgaWYgKHRoaXMuY29udHJvbE1vZGUgPT09IDMpIHtcclxuICAgICAgICAgICAgLy8gPT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT1cclxuICAgICAgICAgICAgLy8gTW9kZSAzOiBQb2ludCAmIENsaWNrIChSYXljYXN0ICYgTW92ZVRvd2FyZClcclxuICAgICAgICAgICAgLy8gPT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT1cclxuICAgICAgICAgICAgY29uc3QgY2xpY2tJbnB1dCA9IHRoaXMuaW5wdXQgYXMgQ2xpY2tJbnB1dDtcclxuICAgICAgICAgICAgY29uc3QgY2xpY2tNb3ZlID0gdGhpcy5tb3ZlbWVudCBhcyBDbGlja01vdmVtZW50O1xyXG5cclxuICAgICAgICAgICAgY2xpY2tNb3ZlLnNwZWVkID0gbW92ZVNwZWVkO1xyXG4gICAgICAgICAgICBjbGlja01vdmUudHVyblNwZWVkID0gdGhpcy5yb3RhdGlvblNwZWVkO1xyXG4gICAgICAgICAgICBjbGlja01vdmUubW9kZWxSb3RhdGlvbk9mZnNldCA9IHRoaXMubW9kZWxSb3RhdGlvbk9mZnNldCB8fCAwO1xyXG5cclxuICAgICAgICAgICAgaWYgKGNsaWNrSW5wdXQuaGFzVGFyZ2V0KSB7XHJcbiAgICAgICAgICAgICAgICBjbGlja01vdmUuZG9Nb3ZlKGNsaWNrSW5wdXQudGFyZ2V0UG9zaXRpb24sIGR0KTtcclxuICAgICAgICAgICAgfVxyXG5cclxuICAgICAgICAgICAgY29uc3QgaXNNb3ZpbmcgPSBjbGlja01vdmUuaXNNb3Zpbmc7XHJcbiAgICAgICAgICAgIHRoaXMudXBkYXRlQW5pbWF0aW9uKGlzTW92aW5nLCBtb3ZlU3BlZWQpO1xyXG4gICAgICAgIH1cclxuICAgIH1cclxuXHJcbiAgICBwcml2YXRlIHVwZGF0ZUFuaW1hdGlvbihpc01vdmluZzogYm9vbGVhbiwgY3VycmVudFNwZWVkOiBudW1iZXIpIHtcclxuICAgICAgICBjb25zdCB0YXJnZXRBbmltID0gaXNNb3ZpbmcgPyB0aGlzLnJ1bkFuaW0gOiB0aGlzLmlkbGVBbmltO1xyXG5cclxuICAgICAgICAvLyAxLiBEdWt1bmdhbiB1bnR1ayBBbmltIENvbXBvbmVudCBtb2Rlcm4gKEFuaW0gU3RhdGUgR3JhcGgpIC0gY2VrIGVudGl0eSBzZW5kaXJpIGF0YXUgY2hpbGRcclxuICAgICAgICBjb25zdCBhbmltQ29tcCA9IHRoaXMuYW5pbUNvbXBvbmVudCB8fCAodGhpcy5hbmltQ29tcG9uZW50ID0gdGhpcy5nZXRBbmltQ29tcG9uZW50KCkpO1xyXG4gICAgICAgIGlmIChhbmltQ29tcCkge1xyXG4gICAgICAgICAgICBhbmltQ29tcC5zZXRCb29sZWFuKCdpc01vdmluZycsIGlzTW92aW5nKTtcclxuICAgICAgICAgICAgLy8gYW5pbUNvbXAuc2V0RmxvYXQoJ3NwZWVkJywgaXNNb3ZpbmcgPyBjdXJyZW50U3BlZWQgOiAwKTtcclxuICAgICAgICB9XHJcblxyXG4gICAgICAgIC8vIDIuIER1a3VuZ2FuIHVudHVrIEFuaW1hdGlvbiBDb21wb25lbnQgbGVnYWN5IC0gY2VrIGVudGl0eSBzZW5kaXJpIGF0YXUgY2hpbGRcclxuICAgICAgICBjb25zdCBsZWdhY3lBbmltID0gdGhpcy5sZWdhY3lBbmltQ29tcG9uZW50IHx8ICh0aGlzLmxlZ2FjeUFuaW1Db21wb25lbnQgPSB0aGlzLmdldExlZ2FjeUFuaW1hdGlvbkNvbXBvbmVudCgpKTtcclxuICAgICAgICBpZiAobGVnYWN5QW5pbSkge1xyXG4gICAgICAgICAgICBpZiAodGhpcy5jdXJyZW50QW5pbSAhPT0gdGFyZ2V0QW5pbSkge1xyXG4gICAgICAgICAgICAgICAgdGhpcy5jdXJyZW50QW5pbSA9IHRhcmdldEFuaW07XHJcbiAgICAgICAgICAgICAgICBsZWdhY3lBbmltLnBsYXkodGFyZ2V0QW5pbSwgMC4yKTtcclxuICAgICAgICAgICAgfVxyXG4gICAgICAgIH1cclxuICAgIH1cclxuXHJcbiAgICBwcml2YXRlIGdldEFuaW1Db21wb25lbnQoKTogcGMuQW5pbUNvbXBvbmVudCB8IG51bGwge1xyXG4gICAgICAgIC8vIENlayBqaWthIGVudGl0eSBjaGlsZCBraHVzdXMgZGktYXNzaWduIHZpYSBhdHRyaWJ1dGVcclxuICAgICAgICBpZiAodGhpcy5hbmltRW50aXR5KSB7XHJcbiAgICAgICAgICAgIGlmICh0aGlzLmFuaW1FbnRpdHkuYW5pbSkgcmV0dXJuIHRoaXMuYW5pbUVudGl0eS5hbmltO1xyXG4gICAgICAgICAgICBpZiAodHlwZW9mICh0aGlzLmFuaW1FbnRpdHkgYXMgYW55KS5maW5kQ29tcG9uZW50ID09PSAnZnVuY3Rpb24nKSB7XHJcbiAgICAgICAgICAgICAgICBjb25zdCBjb21wID0gKHRoaXMuYW5pbUVudGl0eSBhcyBhbnkpLmZpbmRDb21wb25lbnQoJ2FuaW0nKSBhcyBwYy5BbmltQ29tcG9uZW50O1xyXG4gICAgICAgICAgICAgICAgaWYgKGNvbXApIHJldHVybiBjb21wO1xyXG4gICAgICAgICAgICB9XHJcbiAgICAgICAgfVxyXG5cclxuICAgICAgICAvLyBDZWsgcGFkYSBlbnRpdHkgaW5pIGxhbmdzdW5nXHJcbiAgICAgICAgaWYgKHRoaXMuZW50aXR5LmFuaW0pIHJldHVybiB0aGlzLmVudGl0eS5hbmltO1xyXG5cclxuICAgICAgICAvLyBDZWsgcGFkYSBzZWx1cnVoIGhpcmFya2kgY2hpbGQgbWVuZ2d1bmFrYW4gZmluZENvbXBvbmVudFxyXG4gICAgICAgIGlmICh0eXBlb2YgKHRoaXMuZW50aXR5IGFzIGFueSkuZmluZENvbXBvbmVudCA9PT0gJ2Z1bmN0aW9uJykge1xyXG4gICAgICAgICAgICBjb25zdCBjb21wID0gKHRoaXMuZW50aXR5IGFzIGFueSkuZmluZENvbXBvbmVudCgnYW5pbScpIGFzIHBjLkFuaW1Db21wb25lbnQ7XHJcbiAgICAgICAgICAgIGlmIChjb21wKSByZXR1cm4gY29tcDtcclxuICAgICAgICB9XHJcblxyXG4gICAgICAgIC8vIEZhbGxiYWNrOiBjZWsgYW5hay1hbmFrIGxhbmdzdW5nIChkaXJlY3QgY2hpbGRyZW4pXHJcbiAgICAgICAgaWYgKHRoaXMuZW50aXR5LmNoaWxkcmVuICYmIHRoaXMuZW50aXR5LmNoaWxkcmVuLmxlbmd0aCA+IDApIHtcclxuICAgICAgICAgICAgZm9yIChjb25zdCBjaGlsZCBvZiB0aGlzLmVudGl0eS5jaGlsZHJlbikge1xyXG4gICAgICAgICAgICAgICAgY29uc3QgYW5pbSA9IChjaGlsZCBhcyBwYy5FbnRpdHkpLmFuaW07XHJcbiAgICAgICAgICAgICAgICBpZiAoYW5pbSkgcmV0dXJuIGFuaW07XHJcbiAgICAgICAgICAgIH1cclxuICAgICAgICB9XHJcblxyXG4gICAgICAgIHJldHVybiBudWxsO1xyXG4gICAgfVxyXG5cclxuICAgIHByaXZhdGUgZ2V0TGVnYWN5QW5pbWF0aW9uQ29tcG9uZW50KCk6IHBjLkFuaW1hdGlvbkNvbXBvbmVudCB8IG51bGwge1xyXG4gICAgICAgIC8vIENlayBqaWthIGVudGl0eSBjaGlsZCBraHVzdXMgZGktYXNzaWduIHZpYSBhdHRyaWJ1dGVcclxuICAgICAgICBpZiAodGhpcy5hbmltRW50aXR5KSB7XHJcbiAgICAgICAgICAgIGlmICh0aGlzLmFuaW1FbnRpdHkuYW5pbWF0aW9uKSByZXR1cm4gdGhpcy5hbmltRW50aXR5LmFuaW1hdGlvbjtcclxuICAgICAgICAgICAgaWYgKHR5cGVvZiAodGhpcy5hbmltRW50aXR5IGFzIGFueSkuZmluZENvbXBvbmVudCA9PT0gJ2Z1bmN0aW9uJykge1xyXG4gICAgICAgICAgICAgICAgY29uc3QgY29tcCA9ICh0aGlzLmFuaW1FbnRpdHkgYXMgYW55KS5maW5kQ29tcG9uZW50KCdhbmltYXRpb24nKSBhcyBwYy5BbmltYXRpb25Db21wb25lbnQ7XHJcbiAgICAgICAgICAgICAgICBpZiAoY29tcCkgcmV0dXJuIGNvbXA7XHJcbiAgICAgICAgICAgIH1cclxuICAgICAgICB9XHJcblxyXG4gICAgICAgIC8vIENlayBwYWRhIGVudGl0eSBpbmkgbGFuZ3N1bmdcclxuICAgICAgICBpZiAodGhpcy5lbnRpdHkuYW5pbWF0aW9uKSByZXR1cm4gdGhpcy5lbnRpdHkuYW5pbWF0aW9uO1xyXG5cclxuICAgICAgICAvLyBDZWsgcGFkYSBzZWx1cnVoIGhpcmFya2kgY2hpbGQgbWVuZ2d1bmFrYW4gZmluZENvbXBvbmVudFxyXG4gICAgICAgIGlmICh0eXBlb2YgKHRoaXMuZW50aXR5IGFzIGFueSkuZmluZENvbXBvbmVudCA9PT0gJ2Z1bmN0aW9uJykge1xyXG4gICAgICAgICAgICBjb25zdCBjb21wID0gKHRoaXMuZW50aXR5IGFzIGFueSkuZmluZENvbXBvbmVudCgnYW5pbWF0aW9uJykgYXMgcGMuQW5pbWF0aW9uQ29tcG9uZW50O1xyXG4gICAgICAgICAgICBpZiAoY29tcCkgcmV0dXJuIGNvbXA7XHJcbiAgICAgICAgfVxyXG5cclxuICAgICAgICAvLyBGYWxsYmFjazogY2VrIGFuYWstYW5hayBsYW5nc3VuZyAoZGlyZWN0IGNoaWxkcmVuKVxyXG4gICAgICAgIGlmICh0aGlzLmVudGl0eS5jaGlsZHJlbiAmJiB0aGlzLmVudGl0eS5jaGlsZHJlbi5sZW5ndGggPiAwKSB7XHJcbiAgICAgICAgICAgIGZvciAoY29uc3QgY2hpbGQgb2YgdGhpcy5lbnRpdHkuY2hpbGRyZW4pIHtcclxuICAgICAgICAgICAgICAgIGNvbnN0IGFuaW0gPSAoY2hpbGQgYXMgcGMuRW50aXR5KS5hbmltYXRpb247XHJcbiAgICAgICAgICAgICAgICBpZiAoYW5pbSkgcmV0dXJuIGFuaW07XHJcbiAgICAgICAgICAgIH1cclxuICAgICAgICB9XHJcblxyXG4gICAgICAgIHJldHVybiBudWxsO1xyXG4gICAgfVxyXG59XHJcblxyXG5wYy5yZWdpc3RlclNjcmlwdChQbGF5ZXJNb3ZlbWVudCwgXCJwbGF5ZXJNb3ZlbWVudFwiKTtcclxuXHJcblBsYXllck1vdmVtZW50LmF0dHJpYnV0ZXMuYWRkKFwiY29udHJvbE1vZGVcIiwge1xyXG4gICAgdHlwZTogJ251bWJlcicsXHJcbiAgICBkZWZhdWx0OiAwLFxyXG4gICAgZW51bTogW1xyXG4gICAgICAgIHsgJ0dlbnNoaW4gSW1wYWN0IChDYW1lcmEtUmVsYXRpdmUpJzogMCB9LFxyXG4gICAgICAgIHsgJ1R1cm4vVGFuayAoQS9EIFJvdGFzaSwgVy9TIE1hanUtTXVuZHVyKSc6IDEgfSxcclxuICAgICAgICB7ICdGcmVlIFN0cmFmZSAoU3VtYnUgRHVuaWEpJzogMiB9LFxyXG4gICAgICAgIHsgJ0NsaWNrIHRvIE1vdmUgKFBvaW50ICYgQ2xpY2spJzogMyB9XHJcbiAgICBdLFxyXG4gICAgdGl0bGU6IFwiQ29udHJvbCBNb2RlXCIsXHJcbiAgICBkZXNjcmlwdGlvbjogXCJQaWxpaCBnYXlhIGtvbnRyb2wgcGVyZ2VyYWthbiBrYXJha3RlclwiXHJcbn0pO1xyXG5cclxuUGxheWVyTW92ZW1lbnQuYXR0cmlidXRlcy5hZGQoXCJjYW1lcmFFbnRpdHlcIiwge1xyXG4gICAgdHlwZTogJ2VudGl0eScsXHJcbiAgICB0aXRsZTogXCJDYW1lcmEgRW50aXR5XCIsXHJcbiAgICBkZXNjcmlwdGlvbjogXCJLYW1lcmEgeWFuZyBtZW5qYWRpIHBhdG9rYW4gYXJhaCBnZXJhayAoa29zb25na2FuIGppa2Egb3RvbWF0aXMgY2FyaSAnQ2FtZXJhJylcIlxyXG59KTtcclxuXHJcblBsYXllck1vdmVtZW50LmF0dHJpYnV0ZXMuYWRkKFwiYW5pbUVudGl0eVwiLCB7XHJcbiAgICB0eXBlOiAnZW50aXR5JyxcclxuICAgIHRpdGxlOiBcIkFuaW0gRW50aXR5XCIsXHJcbiAgICBkZXNjcmlwdGlvbjogXCJDaGlsZCBlbnRpdHkgeWFuZyBtZW1pbGlraSBrb21wb25lbiBBbmltL0FuaW1hdGlvbiAob3BzaW9uYWwsIGppa2Ega29zb25nIGFrYW4gb3RvbWF0aXMgZGljYXJpIGRpIGNoaWxkKVwiXHJcbn0pO1xyXG5cclxuUGxheWVyTW92ZW1lbnQuYXR0cmlidXRlcy5hZGQoXCJiYXNlVmFsdWVTcGVlZFwiLCB7XHJcbiAgICB0eXBlOiAnbnVtYmVyJyxcclxuICAgIGRlZmF1bHQ6IDIuNSxcclxuICAgIG1pbjogMC41LFxyXG4gICAgbWF4OiAyMCxcclxuICAgIHByZWNpc2lvbjogMixcclxuICAgIGRlc2NyaXB0aW9uOiBcIktlY2VwYXRhbiBqYWxhbiBub3JtYWwga2FyYWt0ZXJcIlxyXG59KTtcclxuXHJcblBsYXllck1vdmVtZW50LmF0dHJpYnV0ZXMuYWRkKFwic3ByaW50TXVsdGlwbGllclwiLCB7XHJcbiAgICB0eXBlOiAnbnVtYmVyJyxcclxuICAgIGRlZmF1bHQ6IDEuOCxcclxuICAgIG1pbjogMS4wLFxyXG4gICAgbWF4OiAzLjAsXHJcbiAgICBwcmVjaXNpb246IDIsXHJcbiAgICB0aXRsZTogXCJTcHJpbnQgTXVsdGlwbGllclwiLFxyXG4gICAgZGVzY3JpcHRpb246IFwiUGVuZ2FsaSBrZWNlcGF0YW4gc2FhdCBtZW5haGFuIHRvbWJvbCBTaGlmdFwiXHJcbn0pO1xyXG5cclxuUGxheWVyTW92ZW1lbnQuYXR0cmlidXRlcy5hZGQoXCJyb3RhdGlvblNwZWVkXCIsIHtcclxuICAgIHR5cGU6ICdudW1iZXInLFxyXG4gICAgZGVmYXVsdDogMTUsXHJcbiAgICBtaW46IDEsXHJcbiAgICBtYXg6IDQwLFxyXG4gICAgdGl0bGU6IFwiUm90YXRpb24gU3BlZWRcIixcclxuICAgIGRlc2NyaXB0aW9uOiBcIktlY2VwYXRhbiBrYXJha3RlciBiZXJwdXRhciBtZW5naGFkYXAgYXJhaCBqYWxhblwiXHJcbn0pO1xyXG5cclxuUGxheWVyTW92ZW1lbnQuYXR0cmlidXRlcy5hZGQoXCJtb2RlbFJvdGF0aW9uT2Zmc2V0XCIsIHtcclxuICAgIHR5cGU6ICdudW1iZXInLFxyXG4gICAgZGVmYXVsdDogMTgwLFxyXG4gICAgdGl0bGU6IFwiTW9kZWwgUm90YXRpb24gT2Zmc2V0XCIsXHJcbiAgICBkZXNjcmlwdGlvbjogXCJPZmZzZXQgc3VkdXQgaGFkYXAgbW9kZWwgKDE4MCBqaWthIG1vZGVsIG1lbmdoYWRhcCBrZSBiZWxha2FuZy9rYW1lcmEsIDAgamlrYSBub3JtYWwpXCJcclxufSk7XHJcblxyXG5QbGF5ZXJNb3ZlbWVudC5hdHRyaWJ1dGVzLmFkZChcInR1cm5TcGVlZFwiLCB7XHJcbiAgICB0eXBlOiAnbnVtYmVyJyxcclxuICAgIGRlZmF1bHQ6IDEzMCxcclxuICAgIG1pbjogMzAsXHJcbiAgICBtYXg6IDM2MCxcclxuICAgIHRpdGxlOiBcIlR1cm4gU3BlZWQgKE1vZGUgVGFuaylcIixcclxuICAgIGRlc2NyaXB0aW9uOiBcIktlY2VwYXRhbiByb3Rhc2kgYmVsb2sgZGkgdGVtcGF0IHNhYXQgTW9kZSBUYW5rXCJcclxufSk7XHJcblxyXG5QbGF5ZXJNb3ZlbWVudC5hdHRyaWJ1dGVzLmFkZChcIm1vdmVtZW50VHlwZVwiLCB7XHJcbiAgICB0eXBlOiAnbnVtYmVyJyxcclxuICAgIGRlZmF1bHQ6IDAsXHJcbiAgICBlbnVtOiBbXHJcbiAgICAgICAgeyAnVHJhbnNmb3JtJzogMCB9LFxyXG4gICAgICAgIHsgJ1BoeXNpY3MnOiAxIH1cclxuICAgIF1cclxufSk7XHJcblxyXG5QbGF5ZXJNb3ZlbWVudC5hdHRyaWJ1dGVzLmFkZChcImlzb21ldHJpY01vZGVcIiwge1xyXG4gICAgdHlwZTogJ2Jvb2xlYW4nLFxyXG4gICAgZGVmYXVsdDogZmFsc2UsXHJcbiAgICB0aXRsZTogXCJJc29tZXRyaWMgTW9kZVwiLFxyXG4gICAgZGVzY3JpcHRpb246IFwiQ2VudGFuZyBoYW55YSBqaWthIG1lbmdndW5ha2FuIGthbWVyYSBpc29tZXRyaWsgNDUgZGVyYWphdFwiXHJcbn0pO1xyXG5cclxuUGxheWVyTW92ZW1lbnQuYXR0cmlidXRlcy5hZGQoXCJpZGxlQW5pbVwiLCB7XHJcbiAgICB0eXBlOiAnc3RyaW5nJyxcclxuICAgIGRlZmF1bHQ6ICdpZGxlJyxcclxuICAgIHRpdGxlOiBcIklkbGUgQW5pbSBOYW1lXCIsXHJcbiAgICBkZXNjcmlwdGlvbjogXCJOYW1hIGFuaW1hc2kgc2FhdCBkaWFtIChpZGxlKVwiXHJcbn0pO1xyXG5cclxuUGxheWVyTW92ZW1lbnQuYXR0cmlidXRlcy5hZGQoXCJydW5BbmltXCIsIHtcclxuICAgIHR5cGU6ICdzdHJpbmcnLFxyXG4gICAgZGVmYXVsdDogJ3J1bicsXHJcbiAgICB0aXRsZTogXCJSdW4vV2FsayBBbmltIE5hbWVcIixcclxuICAgIGRlc2NyaXB0aW9uOiBcIk5hbWEgYW5pbWFzaSBzYWF0IGJlcmphbGFuL2JlcmxhcmlcIlxyXG59KTtcclxuIl19