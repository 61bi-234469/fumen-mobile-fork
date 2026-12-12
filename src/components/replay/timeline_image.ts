type Render = (width: number) => string;

interface TimelineImage {
    render: Render;
    width: number;
    url?: string;
    observer?: ResizeObserver;
}

const images = new WeakMap<HTMLImageElement, TimelineImage>();

const draw = (image: HTMLImageElement, data: TimelineImage) => {
    if (data.width <= 0) return;
    const url = data.render(data.width);
    if (url !== data.url) {
        image.src = url;
        data.url = url;
    }
};

// 縦スクロールバーの出入りでも幅が変わる。再生中の毎 tick のレイアウト計測は避ける。
export const timelineImage = (render: Render) => ({
    oncreate: (image: HTMLImageElement) => {
        const data: TimelineImage = { render, width: image.getBoundingClientRect().width };
        images.set(image, data);
        if (typeof ResizeObserver !== 'undefined') {
            data.observer = new ResizeObserver(([entry]) => {
                data.width = entry.contentRect.width;
                draw(image, data);
            });
            data.observer.observe(image);
        }
        draw(image, data);
    },
    onupdate: (image: HTMLImageElement) => {
        const data = images.get(image);
        if (!data) return;
        data.render = render;
        if (!data.observer) data.width = image.getBoundingClientRect().width;
        draw(image, data);
    },
    ondestroy: (image: HTMLImageElement) => {
        images.get(image)?.observer?.disconnect();
        images.delete(image);
    },
});
