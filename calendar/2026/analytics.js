// Custom events for Simple Analytics. trackEvent(name, meta) sends only an event name and, at most, the
// number of the day ({ den: 3 }). Never pass a password, a typed word or anything else a player entered.
// The stub below queues events that fire before the Simple Analytics script (loaded async) is ready.
(function () {
  window.sa_event =
    window.sa_event ||
    function () {
      var args = [].slice.call(arguments);
      if (window.sa_event.q) {
        window.sa_event.q.push(args);
      } else {
        window.sa_event.q = [args];
      }
    };

  window.trackEvent = function (name, meta) {
    try {
      if (meta) {
        window.sa_event(name, meta);
      } else {
        window.sa_event(name);
      }
    } catch (error) {
      /* statistics must never break the page */
    }
  };
})();
