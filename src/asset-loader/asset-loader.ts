type AssetType = 'texture' | 'model' | 'container' | 'audio' | 'script' | 'other';

class AssetLoader extends pc.ScriptType {
    url: string = '';
    assetType: AssetType = 'other';

    async initialize() {
        this.app.assets.loadFromUrl(this.url, this.assetType, (err: string | null, asset: pc.Asset | undefined) => {
            if (err || !asset) {
                return;
            }

            const resource = asset.resource as pc.ContainerResource;
            const child = resource.instantiateRenderEntity({
                castShadows: true
            });

            // child.setLocalPosition(new pc.Vec3(0, -0.5, 0));

            this.entity.addChild(child);

            child.setLocalPosition(new pc.Vec3(0, -0.5, 0));

            if (this.entity.anim) {
                this.entity.anim.rootBone = child;
                this.entity.anim.playing = true;
                this.entity.anim.baseLayer.play("Idle");
            }

            this.app.fire('asset:loaded', asset);
        });
    }
}

pc.registerScript(AssetLoader, 'assetLoader');

AssetLoader.attributes.add('url', {
    type: 'string',
    default: '',
    description: 'URL of the asset to load',
});

AssetLoader.attributes.add('assetType', {
    type: 'string',
    default: 'other',
    enum: [
        { 'texture': 'texture' },
        { 'model': 'model' },
        { 'container': 'container' },
        { 'audio': 'audio' },
        { 'script': 'script' },
        { 'other': 'other' },
    ]
});