
    let snapshot = { status: 'loading', value: {}, writable: false }
    const subscribers = new Set()
    const notify = () => { for (const fn of subscribers) fn() }
    const pull = (scope) => {
      try {
        const next = scope.getSnapshot()
        snapshot = { status: next.status, value: next.value || {}, writable: next.writable !== false }
      } catch (error) {
        snapshot = { ...snapshot, status: 'unavailable' }
      }
      notify()
    }
