const express = require('express');
const { protect, staff } = require('../middleware/auth');
const controller = require('../controllers/userController');

const router = express.Router();
router.use(protect, staff);
router.get('/', controller.getUsers);
router.post('/', async (req, res) => res.status(201).json({ user: await controller.invite(req, req.body ?? {}) }));
router.get('/export', (req, res, next) => {
    if (req.app.locals.config.demo) return res.status(403).json({ message: 'Exports are disabled in the demo' });
    return controller.exportUsers(req, res, next);
});
router.post('/import', controller.importUsers);
router.post('/bulk', controller.bulk);
router.get('/:id', controller.getUserById);
router.patch('/:id', controller.updateUser);
router.put('/:id', controller.updateUser);
router.delete('/:id', controller.deleteUser);

module.exports = router;
