// Deployment configuration for the static, single-file application.
export default {
    worker: {
        name: 'lunar-birthday-calendar',
        compatibilityDate: '2026-11-25',
        domains: ['lunar.liygfg.com'],
        workersDev: true
    }
};
