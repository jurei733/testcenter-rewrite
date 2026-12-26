import {Component, type OnDestroy} from '@angular/core';
import {MatButtonModule} from '@angular/material/button';

// Keep the address of the interrupted run. No Test, Player, answer or
// participant data may be mounted before a successful server check.
@Component({
  selector: 'app-native-run-reconnect',
  standalone: true,
  imports: [MatButtonModule],
  host: {'(window:online)': 'retry()'},
  template: '<main>' +
    '<h1>Verbindung unterbrochen</h1>' +
    '<p role="status">Die Sitzung konnte nicht geprüft werden. ' +
      'Sobald Ihr Gerät wieder online ist, versucht die Anwendung, den Test fortzusetzen.</p>' +
    '<button matButton="filled" type="button" (click)="retry()">Erneut versuchen</button>' +
    '</main>',
  styles: 'main{padding:24px;max-width:36rem;margin:10vh auto;overflow-wrap:anywhere}'
})
export class NativeRunReconnectComponent implements OnDestroy {
  // Firefox can report an online connection after a reload without
  // dispatching an online event to the newly loaded document. Check
  // the local flag only while offline. No polling of the server.
  private readonly watch = navigator.onLine ? undefined : window.setInterval(() => {
    if (navigator.onLine) this.retry();
  }, 1000);

  retry(): void {
    window.clearInterval(this.watch);
    window.location.reload();
  }

  ngOnDestroy(): void {
    window.clearInterval(this.watch);
  }
}
