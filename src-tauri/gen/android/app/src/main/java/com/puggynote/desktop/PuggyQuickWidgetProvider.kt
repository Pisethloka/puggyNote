package com.puggynote.desktop

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews

class PuggyQuickWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetIds: IntArray
  ) {
    for (widgetId in appWidgetIds) {
      val views = RemoteViews(context.packageName, R.layout.puggy_widget)
      views.setOnClickPendingIntent(R.id.widget_btn_new, buildActionIntent(context, 101, "new_note"))
      views.setOnClickPendingIntent(R.id.widget_btn_search, buildActionIntent(context, 102, "search"))
      views.setOnClickPendingIntent(R.id.widget_btn_focus, buildActionIntent(context, 103, "focus"))
      appWidgetManager.updateAppWidget(widgetId, views)
    }
  }

  private fun buildActionIntent(context: Context, requestCode: Int, action: String): PendingIntent {
    val intent = Intent(context, MainActivity::class.java).apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
      putExtra("puggy_action", action)
    }
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    return PendingIntent.getActivity(context, requestCode, intent, flags)
  }
}
