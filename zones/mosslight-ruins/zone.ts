import { plot } from '../plots/plot.ts';

// `thing 9` is a fallen column that stands only once, so it is part of the ground's own shape: with its faces turned, the cook joins the far steps of
// the whole ground differently, and the tower in the middle is gone from 8 km on. The other 83 columns are copies, and are turned.
export default plot({ slug: 'mosslight-ruins', name: 'Mosslight Ruins', inside: 'in the Mosslight Ruins', view: 'high', asDrawn: ['thing 9'] });
