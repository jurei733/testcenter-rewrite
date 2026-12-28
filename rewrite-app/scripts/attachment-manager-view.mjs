const routeBase = (target) => '/app/attachment-manager/' + encodeURIComponent(target.group);
export const overviewRoute = (target) => routeBase(target) + '/attachment-overview';
export const captureRoute = (target) => routeBase(target) + '/capture-image';
export const overview = (view) => view.locator('app-native-attachment-overview');
export const sidebar = (view) => overview(view).locator('mat-sidenav');
