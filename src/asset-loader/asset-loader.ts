type AssetType = 'texture' | 'model' | 'container' | 'audio' | 'script' | 'other';

class AssetLoader extends pc.ScriptType {
    url: string = '';
    assetType: AssetType = 'other';

    initialize() {
        this.app.assets.loadFromUrl(this.url, this.assetType, (err: string | null, asset: pc.Asset | undefined) => {
            if (err || !asset) {
                return;
            }

            console.log(asset);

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
        { 'texture' : 'texture' },
        { 'model' : 'model' },
        { 'container' : 'container' },
        { 'audio' : 'audio' },
        { 'script' : 'script' },
        { 'other' : 'other' },
    ]
});