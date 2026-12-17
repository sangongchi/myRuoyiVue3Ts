import router, { constantRoutes } from './router'
import NProgress from 'nprogress'
import 'nprogress/nprogress.css'
import useSettingsStore from '@/store/modules/settings'
import usePermissionStore from '@/store/modules/permission'

NProgress.configure({ showSpinner: false })

router.beforeEach((to, from, next) => {
  NProgress.start()
  to.meta.title && useSettingsStore().setTitle(to.meta.title)

  const permissionStore = usePermissionStore()
  if (permissionStore.sidebarRouters.length === 0) {
    permissionStore.$patch({
      routes: constantRoutes,
      addRoutes: constantRoutes,
      defaultRoutes: constantRoutes,
      sidebarRouters: constantRoutes,
      topbarRouters: constantRoutes
    })
  }

  next()
})

router.afterEach(() => {
  NProgress.done()
})
