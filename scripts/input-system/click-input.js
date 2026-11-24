"use strict";
class ClickInput {
    constructor(app, cameraEntity, ignoreEntity) {
        this.hasTarget = false;
        this.disabled = false;
        // Thresholds untuk membedakan antara Tap (jalan) dan Drag/Swipe (gerak kamera)
        this.dragThreshold = 10; // Toleransi pergeseran pixel
        this.maxTapDuration = 300; // Toleransi durasi sentuhan tap (ms)
        this.pointerStartX = 0;
        this.pointerStartY = 0;
        this.pointerStartTime = 0;
        this.isTracking = false;
        this.isDragAction = false;
        // Scratch vector untuk kalkulasi raycast tanpa alokasi GC setiap klik
        this.rayStart = new pc.Vec3();
        this.rayEnd = new pc.Vec3();
        this.app = app;
        this.cameraEntity = cameraEntity;
        this.ignoreEntity = ignoreEntity;
        this.value = new pc.Vec3();
        this.targetPosition = new pc.Vec3();
        this.bindEvents();
    }
    bindEvents() {
        // Event Mouse
        this.app.mouse?.on(pc.EVENT_MOUSEDOWN, this.onMouseDown, this);
        this.app.mouse?.on(pc.EVENT_MOUSEMOVE, this.onMouseMove, this);
        this.app.mouse?.on(pc.EVENT_MOUSEUP, this.onMouseUp, this);
        // Event Touch (Mobile)
        this.app.touch?.on(pc.EVENT_TOUCHSTART, this.onTouchStart, this);
        this.app.touch?.on(pc.EVENT_TOUCHMOVE, this.onTouchMove, this);
        this.app.touch?.on(pc.EVENT_TOUCHEND, this.onTouchEnd, this);
        this.app.touch?.on(pc.EVENT_TOUCHCANCEL, this.onTouchCancel, this);
    }
    onMouseDown(event) {
        if (event.button === pc.MOUSEBUTTON_LEFT) {
            this.startTracking(event.x, event.y);
        }
    }
    onMouseMove(event) {
        this.checkDrag(event.x, event.y);
    }
    onMouseUp(event) {
        if (event.button === pc.MOUSEBUTTON_LEFT) {
            this.endTracking(event.x, event.y);
        }
    }
    onTouchStart(event) {
        if (event.touches.length === 1) {
            const touch = event.touches[0];
            this.startTracking(touch.x, touch.y);
        }
        else if (event.touches.length > 1) {
            // Jika multi-touch (pinch-to-zoom), batalkan tracking tap
            this.isDragAction = true;
        }
    }
    onTouchMove(event) {
        if (event.touches.length === 1) {
            this.checkDrag(event.touches[0].x, event.touches[0].y);
        }
        else if (event.touches.length > 1) {
            this.isDragAction = true;
        }
    }
    onTouchEnd(event) {
        if (event.changedTouches.length > 0) {
            const touch = event.changedTouches[0];
            this.endTracking(touch.x, touch.y);
        }
        else {
            this.cancelTracking();
        }
    }
    onTouchCancel() {
        this.cancelTracking();
    }
    startTracking(screenX, screenY) {
        this.pointerStartX = screenX;
        this.pointerStartY = screenY;
        this.pointerStartTime = performance.now();
        this.isTracking = true;
        this.isDragAction = false;
    }
    checkDrag(screenX, screenY) {
        if (!this.isTracking)
            return;
        const dx = screenX - this.pointerStartX;
        const dy = screenY - this.pointerStartY;
        if (Math.hypot(dx, dy) > this.dragThreshold) {
            this.isDragAction = true; // Terdeteksi gesture swipe / drag kamera
        }
    }
    endTracking(screenX, screenY) {
        if (!this.isTracking)
            return;
        const elapsed = performance.now() - this.pointerStartTime;
        const dx = screenX - this.pointerStartX;
        const dy = screenY - this.pointerStartY;
        const distance = Math.hypot(dx, dy);
        // Hanya tembakkan raycast dan perintah jalan jika sentuhan merupakan TAP murni:
        // 1. Tidak terdeteksi drag (isDragAction === false)
        // 2. Jarak pergeseran titik awal dan titik lepas di bawah threshold (< 10px)
        // 3. Durasi sentuh singkat di bawah maxTapDuration (< 300ms)
        if (!this.isDragAction && distance <= this.dragThreshold && elapsed <= this.maxTapDuration) {
            this.handlePointerDown(screenX, screenY);
        }
        this.cancelTracking();
    }
    cancelTracking() {
        this.isTracking = false;
        this.isDragAction = false;
        this.pointerStartTime = 0;
    }
    /**
     * Memproses posisi layar (X, Y) menjadi posisi 3D di dunia menggunakan Raycast
     */
    handlePointerDown(screenX, screenY) {
        if (this.disabled)
            return;
        const camera = this.getCamera();
        if (!camera || !camera.camera) {
            console.warn("[ClickInput] Kamera tidak ditemukan untuk melakukan raycast.");
            return;
        }
        // 1. Mengubah koordinat layar menjadi titik awal (nearClip) dan titik akhir (farClip)
        camera.camera.screenToWorld(screenX, screenY, camera.camera.nearClip, this.rayStart);
        camera.camera.screenToWorld(screenX, screenY, camera.camera.farClip, this.rayEnd);
        let hitFound = false;
        // 2. Raycast ke Physics Rigidbody di dalam scene dengan FILTERING agar tidak mengenai badan Player sendiri
        const rbSystem = this.app.systems.rigidbody;
        if (rbSystem) {
            const result = rbSystem.raycastFirst(this.rayStart, this.rayEnd, {
                filterCallback: (entity) => {
                    // Abaikan entity player sendiri atau turunannya agar raycast tembus ke lantai di bawahnya
                    if (this.ignoreEntity) {
                        if (entity === this.ignoreEntity || entity.isDescendantOf(this.ignoreEntity)) {
                            return false;
                        }
                    }
                    if (entity.tags && entity.tags.has('player')) {
                        return false;
                    }
                    return true;
                }
            });
            if (result) {
                this.targetPosition.copy(result.point);
                hitFound = true;
            }
        }
        // 3. Fallback: Jika tidak mengenai collider physics, intersect dengan bidang lantai setinggi kaki player
        if (!hitFound) {
            const groundY = this.ignoreEntity ? this.ignoreEntity.getPosition().y : 0;
            hitFound = this.intersectGroundPlane(this.rayStart, this.rayEnd, groundY, this.targetPosition);
        }
        if (hitFound) {
            this.hasTarget = true;
            this.value.copy(this.targetPosition);
            // Tembakkan event global jika ada sistem lain yang ingin mendengarkan klik
            this.app.fire("input:clickTarget", this.targetPosition);
        }
    }
    /**
     * Menghitung titik potong Ray dengan bidang datar (Plane Y = groundY)
     */
    intersectGroundPlane(start, end, groundY, out) {
        const deltaY = end.y - start.y;
        if (Math.abs(deltaY) < 0.00001)
            return false;
        const t = (groundY - start.y) / deltaY;
        if (t < 0 || t > 1)
            return false;
        out.lerp(start, end, t);
        return true;
    }
    getCamera() {
        if (this.cameraEntity)
            return this.cameraEntity;
        // Cari kamera bernama 'Camera' di root scene
        const cam = this.app.root.findByName('Camera');
        if (cam)
            return cam;
        // Atau cari dari sistem kamera PlayCanvas
        const cameras = this.app.systems.camera?.cameras;
        return cameras && cameras[0] ? cameras[0].entity : null;
    }
    setDisabled(disabled) {
        this.disabled = disabled;
        if (disabled) {
            this.clearTarget();
        }
    }
    clearTarget() {
        this.hasTarget = false;
        this.value.set(0, 0, 0);
    }
    destroy() {
        this.app.mouse?.off(pc.EVENT_MOUSEDOWN, this.onMouseDown, this);
        this.app.mouse?.off(pc.EVENT_MOUSEMOVE, this.onMouseMove, this);
        this.app.mouse?.off(pc.EVENT_MOUSEUP, this.onMouseUp, this);
        this.app.touch?.off(pc.EVENT_TOUCHSTART, this.onTouchStart, this);
        this.app.touch?.off(pc.EVENT_TOUCHMOVE, this.onTouchMove, this);
        this.app.touch?.off(pc.EVENT_TOUCHEND, this.onTouchEnd, this);
        this.app.touch?.off(pc.EVENT_TOUCHCANCEL, this.onTouchCancel, this);
    }
}
