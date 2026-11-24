class ClickInput implements IInput {
    value: pc.Vec3;
    targetPosition: pc.Vec3;
    hasTarget: boolean = false;
    disabled: boolean = false;
    app: pc.AppBase;
    cameraEntity?: pc.Entity;
    ignoreEntity?: pc.Entity;

    // Thresholds untuk membedakan antara Tap (jalan) dan Drag/Swipe (gerak kamera)
    public dragThreshold: number = 10; // Toleransi pergeseran pixel
    public maxTapDuration: number = 300; // Toleransi durasi sentuhan tap (ms)

    private pointerStartX: number = 0;
    private pointerStartY: number = 0;
    private pointerStartTime: number = 0;
    private isTracking: boolean = false;
    private isDragAction: boolean = false;

    // Scratch vector untuk kalkulasi raycast tanpa alokasi GC setiap klik
    private rayStart: pc.Vec3 = new pc.Vec3();
    private rayEnd: pc.Vec3 = new pc.Vec3();

    constructor(app: pc.AppBase, cameraEntity?: pc.Entity, ignoreEntity?: pc.Entity) {
        this.app = app;
        this.cameraEntity = cameraEntity;
        this.ignoreEntity = ignoreEntity;
        this.value = new pc.Vec3();
        this.targetPosition = new pc.Vec3();
        this.bindEvents();
    }

    private bindEvents(): void {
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

    private onMouseDown(event: pc.MouseEvent): void {
        if (event.button === pc.MOUSEBUTTON_LEFT) {
            this.startTracking(event.x, event.y);
        }
    }

    private onMouseMove(event: pc.MouseEvent): void {
        this.checkDrag(event.x, event.y);
    }

    private onMouseUp(event: pc.MouseEvent): void {
        if (event.button === pc.MOUSEBUTTON_LEFT) {
            this.endTracking(event.x, event.y);
        }
    }

    private onTouchStart(event: pc.TouchEvent): void {
        if (event.touches.length === 1) {
            const touch = event.touches[0];
            this.startTracking(touch.x, touch.y);
        } else if (event.touches.length > 1) {
            // Jika multi-touch (pinch-to-zoom), batalkan tracking tap
            this.isDragAction = true;
        }
    }

    private onTouchMove(event: pc.TouchEvent): void {
        if (event.touches.length === 1) {
            this.checkDrag(event.touches[0].x, event.touches[0].y);
        } else if (event.touches.length > 1) {
            this.isDragAction = true;
        }
    }

    private onTouchEnd(event: pc.TouchEvent): void {
        if (event.changedTouches.length > 0) {
            const touch = event.changedTouches[0];
            this.endTracking(touch.x, touch.y);
        } else {
            this.cancelTracking();
        }
    }

    private onTouchCancel(): void {
        this.cancelTracking();
    }

    private startTracking(screenX: number, screenY: number): void {
        this.pointerStartX = screenX;
        this.pointerStartY = screenY;
        this.pointerStartTime = performance.now();
        this.isTracking = true;
        this.isDragAction = false;
    }

    private checkDrag(screenX: number, screenY: number): void {
        if (!this.isTracking) return;

        const dx = screenX - this.pointerStartX;
        const dy = screenY - this.pointerStartY;
        if (Math.hypot(dx, dy) > this.dragThreshold) {
            this.isDragAction = true; // Terdeteksi gesture swipe / drag kamera
        }
    }

    private endTracking(screenX: number, screenY: number): void {
        if (!this.isTracking) return;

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

    private cancelTracking(): void {
        this.isTracking = false;
        this.isDragAction = false;
        this.pointerStartTime = 0;
    }

    /**
     * Memproses posisi layar (X, Y) menjadi posisi 3D di dunia menggunakan Raycast
     */
    private handlePointerDown(screenX: number, screenY: number): void {
        if (this.disabled) return;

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
                filterCallback: (entity: pc.Entity) => {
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
    private intersectGroundPlane(start: pc.Vec3, end: pc.Vec3, groundY: number, out: pc.Vec3): boolean {
        const deltaY = end.y - start.y;
        if (Math.abs(deltaY) < 0.00001) return false;

        const t = (groundY - start.y) / deltaY;
        if (t < 0 || t > 1) return false;

        out.lerp(start, end, t);
        return true;
    }

    private getCamera(): pc.Entity | null {
        if (this.cameraEntity) return this.cameraEntity;

        // Cari kamera bernama 'Camera' di root scene
        const cam = this.app.root.findByName('Camera') as pc.Entity;
        if (cam) return cam;

        // Atau cari dari sistem kamera PlayCanvas
        const cameras = (this.app.systems as any).camera?.cameras;
        return cameras && cameras[0] ? cameras[0].entity : null;
    }

    public setDisabled(disabled: boolean): void {
        this.disabled = disabled;
        if (disabled) {
            this.clearTarget();
        }
    }

    public clearTarget(): void {
        this.hasTarget = false;
        this.value.set(0, 0, 0);
    }

    public destroy(): void {
        this.app.mouse?.off(pc.EVENT_MOUSEDOWN, this.onMouseDown, this);
        this.app.mouse?.off(pc.EVENT_MOUSEMOVE, this.onMouseMove, this);
        this.app.mouse?.off(pc.EVENT_MOUSEUP, this.onMouseUp, this);

        this.app.touch?.off(pc.EVENT_TOUCHSTART, this.onTouchStart, this);
        this.app.touch?.off(pc.EVENT_TOUCHMOVE, this.onTouchMove, this);
        this.app.touch?.off(pc.EVENT_TOUCHEND, this.onTouchEnd, this);
        this.app.touch?.off(pc.EVENT_TOUCHCANCEL, this.onTouchCancel, this);
    }
}
