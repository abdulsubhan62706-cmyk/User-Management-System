const { fixture } = require('../test/fixture.cjs');

fixture({ port: 5100, origin: 'http://localhost:5100' }).then(app => {
    for (const signal of ['SIGTERM', 'SIGINT']) {
        process.once(signal, () => app.stop().catch(() => { process.exitCode = 1; }));
    }
}).catch(error => {
    console.error(error);
    process.exitCode = 1;
});
